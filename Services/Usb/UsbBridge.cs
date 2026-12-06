using System.Diagnostics;
using System.Text.Json;

sealed record PhoneLink(string Status, string? Transport = null);

sealed class UsbBridge(AndroidTools tools, int displayPort, bool openOnConnect, IHostApplicationLifetime lifetime,
    string dataPath) : BackgroundService
{
    private readonly SemaphoreSlim gate = new(1);
    private WirelessDevice? wireless = WirelessDevice.Read(Path.Combine(dataPath, "wireless-device.json"));
    private PhoneLink link = new("checking");
    private string? activeDevice;
    private string? activeTransport;
    private bool browserOpened;
    private long lastWirelessDiscovery;
    public PhoneLink Link => Volatile.Read(ref link);
    public string Status => Link.Status;
    public bool WirelessPaired => Volatile.Read(ref wireless) != null;

    public async Task<string[]?> DiscoverPairingAddressesAsync(CancellationToken token)
    {
        if (tools.FindAdb() is not { } adb) return null;
        try
        {
            var (code, output) = await RunAsync(adb, token, "mdns", "services");
            return code == 0 ? WirelessDevice.PairingAddresses(output) : null;
        }
        catch (Exception error) when (!token.IsCancellationRequested &&
            error is System.ComponentModel.Win32Exception or IOException or OperationCanceledException)
        {
            return null;
        }
    }

    public async Task<string?> PairAsync(string? address, string? code, CancellationToken token)
    {
        var endpoint = WirelessDevice.LocalAddress(address);
        if (endpoint == null || code is not { Length: 6 } || !code.All(char.IsAsciiDigit))
            return "请输入配对弹窗显示的局域网 IPv4 地址、端口和六位配对码。";
        return await ChangeWirelessAsync(async (adb, operationToken) =>
        {
            var (result, output) = await RunWithInputAsync(adb, operationToken, 15, code, "pair", endpoint);
            var device = result == 0 ? WirelessDevice.FromPairingResult(output) : null;
            if (device == null) return "配对失败。请让手机停留在配对码弹窗，核对地址和配对码后重试。";
            await ClearWirelessMappingAsync(adb, operationToken);
            SaveWireless(device);
            return null;
        }, token);
    }

    public async Task<string?> ConnectAsync(string? address, CancellationToken token)
    {
        var endpoint = WirelessDevice.LocalAddress(address);
        if (endpoint == null || endpoint.EndsWith(":5555", StringComparison.Ordinal))
            return "请输入「无线调试」主页面的 IP 地址和端口。";
        return await ChangeWirelessAsync(async (adb, operationToken) =>
        {
            if (wireless is not { } paired) return "请先用手机上的六位配对码完成配对。";
            if (await AdvertisedSerialAsync(adb, paired, operationToken, endpoint) is { } serial)
                return await ConnectAdvertisedAsync(adb, serial, operationToken)
                    ? null : "连接失败。请确认手机仍开启无线调试，再重试。";

            var (code, _) = await RunAsync(adb, operationToken, "connect", endpoint);
            if (code != 0) return "连接失败，请检查两台设备是否在同一 Wi-Fi，以及连接端口是否变化。";
            var (idCode, id) = await RunAsync(adb, operationToken, "-s", endpoint, "shell", "getprop", "persist.adb.wifi.guid");
            var (portCode, port) = await RunAsync(adb, operationToken, "-s", endpoint, "shell", "getprop", "service.adb.tls.port");
            if (idCode != 0 || portCode != 0 || !paired.MatchesId(id.Trim()) || endpoint.Split(':')[1] != port.Trim())
                return "未确认已配对手机的无线调试连接。请核对设备和无线调试主页面的端口。";
            SaveWireless(paired with { Address = endpoint });
            return null;
        }, token);
    }

    public Task<string?> ClearWirelessAsync(CancellationToken token) =>
        ChangeWirelessAsync(async (adb, operationToken) =>
        {
            await ClearWirelessMappingAsync(adb, operationToken);
            SaveWireless(null);
            return null;
        }, token);

    private async Task<string?> ChangeWirelessAsync(Func<string, CancellationToken, Task<string?>> action, CancellationToken token)
    {
        await gate.WaitAsync(token);
        try
        {
            return tools.FindAdb() is { } adb ? await action(adb, token) : "请先安装 Android Platform-Tools。";
        }
        catch (Exception error) when (!token.IsCancellationRequested &&
            error is System.ComponentModel.Win32Exception or IOException or OperationCanceledException)
        {
            return "无线调试操作未完成，请检查手机连接后重试。";
        }
        finally { gate.Release(); }
    }

    private void SaveWireless(WirelessDevice? next)
    {
        PanelSettings.Save(Path.Combine(dataPath, "wireless-device.json"), JsonSerializer.SerializeToUtf8Bytes(next));
        Volatile.Write(ref wireless, next);
        lastWirelessDiscovery = 0;
    }

    private async Task ClearWirelessMappingAsync(string adb, CancellationToken token)
    {
        if (activeTransport != "wifi" || activeDevice is not { } serial) return;
        Volatile.Write(ref link, new PhoneLink("checking"));
        var (code, _) = await RunAsync(adb, token, "-s", serial, "reverse", "--remove", $"tcp:{displayPort}");
        if (code != 0 && (await DevicesAsync(adb, token)).Any(device => device.Serial == serial && device.State == "device"))
            throw new IOException("The wireless display mapping could not be removed.");
        activeDevice = activeTransport = null;
        browserOpened = false;
    }

    protected override async Task ExecuteAsync(CancellationToken token)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(3));
        do
        {
            await gate.WaitAsync(token);
            try
            {
                var adbPath = tools.FindAdb();
                var current = adbPath is null ? new PhoneLink("tools-missing") : await CheckAsync(adbPath, token);
                if (current.Status != "ready") browserOpened = false;
                Volatile.Write(ref link, current);
            }
            catch (Exception error) when (!token.IsCancellationRequested &&
                error is System.ComponentModel.Win32Exception or IOException or OperationCanceledException)
            {
                Volatile.Write(ref link, new PhoneLink("error"));
            }
            finally { gate.Release(); }
        } while (await timer.WaitForNextTickAsync(token));
    }

    private static async Task<(string Serial, string State)[]> DevicesAsync(string adbPath, CancellationToken token)
    {
        var (code, output) = await RunAsync(adbPath, token, "devices");
        if (code != 0) throw new IOException("ADB could not list devices.");
        return output.Split('\n', StringSplitOptions.TrimEntries)
            .Select(line => line.Split('\t', StringSplitOptions.TrimEntries))
            .Where(parts => parts.Length == 2 && !parts[0].StartsWith("emulator-", StringComparison.Ordinal))
            .Select(parts => (parts[0], parts[1])).ToArray();
    }

    private async Task<PhoneLink> CheckAsync(string adbPath, CancellationToken token)
    {
        var devices = await DevicesAsync(adbPath, token);
        var device = devices.FirstOrDefault(item => item.State == "device" && wireless?.Matches(item.Serial) == true);
        if (device.Serial == null && wireless is { } paired &&
            (lastWirelessDiscovery == 0 || Stopwatch.GetElapsedTime(lastWirelessDiscovery) >= TimeSpan.FromSeconds(10)))
        {
            lastWirelessDiscovery = Stopwatch.GetTimestamp();
            try
            {
                if (await AdvertisedSerialAsync(adbPath, paired, token) is { } serial &&
                    await ConnectAdvertisedAsync(adbPath, serial, token))
                    device = (serial, "device");
            }
            catch (Exception error) when (!token.IsCancellationRequested &&
                error is IOException or OperationCanceledException)
            {
                // Discovery failures should not interrupt an available USB connection.
            }
        }
        var transport = "wifi";
        if (device.Serial == null)
        {
            var usb = devices.Where(item => !item.Serial.Contains(':') &&
                !item.Serial.Contains("._adb", StringComparison.Ordinal)).ToArray();
            if (usb.Length == 0) return new(wireless == null ? "disconnected" : "waiting-wireless");
            if (usb.Length > 1) return new("multiple");
            device = usb[0];
            transport = "usb";
        }
        if (device.State == "unauthorized") return new("unauthorized");
        if (device.State != "device") return new("offline");

        if (activeDevice != device.Serial && activeTransport == "wifi")
            await ClearWirelessMappingAsync(adbPath, token);

        var endpoint = $"tcp:{displayPort}";
        var (listCode, list) = await RunAsync(adbPath, token, "-s", device.Serial, "reverse", "--list");
        if (listCode != 0) return new("error");
        var existing = list.Split('\n', StringSplitOptions.TrimEntries)
            .Select(line => line.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .FirstOrDefault(fields => fields.Length >= 2 && fields[^2] == endpoint);
        if (existing is not null && existing[^1] != endpoint) return new("port-in-use");
        if (existing is null || device.Serial != activeDevice && transport == "wifi")
        {
            var args = existing is null
                ? new[] { "-s", device.Serial, "reverse", "--no-rebind", endpoint, endpoint }
                : new[] { "-s", device.Serial, "reverse", endpoint, endpoint };
            var (bindCode, _) = await RunAsync(adbPath, token, args);
            if (bindCode != 0) return new("error");
        }
        if (activeDevice != device.Serial) browserOpened = false;
        activeDevice = device.Serial;
        activeTransport = transport;
        if ((openOnConnect || transport == "wifi") && lifetime.ApplicationStarted.IsCancellationRequested && !browserOpened)
        {
            browserOpened = true;
            try
            {
                await RunAsync(adbPath, token, "-s", device.Serial, "shell", "am", "start",
                    "-a", "android.intent.action.VIEW", "-d", $"http://127.0.0.1:{displayPort}/");
            }
            catch (OperationCanceledException) when (!token.IsCancellationRequested) { }
        }
        return new("ready", transport);
    }

    private static async Task<string?> AdvertisedSerialAsync(string adbPath, WirelessDevice paired,
        CancellationToken token, string? address = null)
    {
        var (code, output) = await RunAsync(adbPath, token, "mdns", "services");
        return code == 0 ? paired.FindAdvertisedSerial(output, address) : null;
    }

    private static async Task<bool> ConnectAdvertisedAsync(string adbPath, string serial, CancellationToken token)
    {
        var (code, _) = await RunAsync(adbPath, token, "connect", serial);
        return code == 0 && (await DevicesAsync(adbPath, token)).Any(item => item.Serial == serial && item.State == "device");
    }

    private static Task<(int Code, string Output)> RunAsync(string adbPath, CancellationToken token, params string[] arguments) =>
        RunWithInputAsync(adbPath, token, 5, null, arguments);

    private static async Task<(int Code, string Output)> RunWithInputAsync(string adbPath, CancellationToken token,
        int timeoutSeconds, string? input, params string[] arguments)
    {
        var launch = new ProcessStartInfo(adbPath)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardInput = input != null,
            RedirectStandardError = true
        };
        foreach (var argument in arguments) launch.ArgumentList.Add(argument);
        using var process = Process.Start(launch) ?? throw new IOException("ADB did not start.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
        var output = process.StandardOutput.ReadToEndAsync(timeout.Token);
        var errors = process.StandardError.ReadToEndAsync(timeout.Token);
        try
        {
            if (input != null)
            {
                await process.StandardInput.WriteLineAsync(input.AsMemory(), timeout.Token);
                process.StandardInput.Close();
            }
            await process.WaitForExitAsync(timeout.Token);
            await errors;
            return (process.ExitCode, await output);
        }
        catch (OperationCanceledException)
        {
            if (!process.HasExited) process.Kill();
            throw;
        }
    }
}
