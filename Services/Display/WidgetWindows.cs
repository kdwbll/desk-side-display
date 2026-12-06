using System.Collections.Concurrent;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

static partial class WidgetWindows
{
    private static readonly BlockingCollection<Action> ClipboardJobs = new(8);
    private static readonly Lazy<Thread> ClipboardThread = new(() =>
    {
        var thread = new Thread(() =>
        {
            foreach (var job in ClipboardJobs.GetConsumingEnumerable()) job();
        }) { Name = "Desk Side Display clipboard", IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return thread;
    });
    private static readonly object NetworkGate = new();
    private static (string Id, long ReadingAt, long Received, long Sent, double? Down, double? Up)? previousNetwork;
    private static (IPAddress Address, long Started, Task<long?> Reading)? previousGateway;

    public static uint ClipboardVersion => GetClipboardSequenceNumber();

    public static Task<Dictionary<string, object?>> ClipboardValues(HashSet<string> requested, bool includeThumbnails) =>
        InClipboard(() =>
        {
            var version = ClipboardVersion;
            var values = new Dictionary<string, object?>();
            if (requested.Contains("clipboard.text") && Clipboard.ContainsText() && Clipboard.GetText() is { Length: > 0 } text)
                values["clipboard.text"] = Limit(text, 2048);
            if (requested.Contains("clipboard.image") && Clipboard.ContainsImage())
            {
                using var image = Clipboard.GetImage();
                if (image != null && Thumbnail(image) is string thumbnail) values["clipboard.image"] = thumbnail;
            }
            if (requested.Contains("clipboard.files") && Clipboard.ContainsFileDropList())
            {
                var files = Clipboard.GetFileDropList().Cast<string>().Take(6).Select(file => FileItem(file, includeThumbnails)).ToArray();
                if (files.Length > 0) values["clipboard.files"] = files;
            }
            if (version != ClipboardVersion) return new();
            if (version != 0 && values.Count > 0) values["clipboard.sequence"] = version;
            return values;
        }, new());

    public static Task<bool> Copy(string text) => InClipboard(() =>
    {
        Clipboard.SetText(text);
        return true;
    }, false);

    public static Task<string[]> ClipboardFilePaths(uint version) => InClipboard(() =>
    {
        if (version != ClipboardVersion || !Clipboard.ContainsFileDropList()) return [];
        var files = Clipboard.GetFileDropList().Cast<string>().Take(257).ToArray();
        return files.Length <= 256 && version == ClipboardVersion ? files : [];
    }, Array.Empty<string>());

    public static Task<bool> RestoreFiles(string[] files) => InClipboard(() =>
    {
        var list = new StringCollection();
        list.AddRange(files);
        Clipboard.SetFileDropList(list);
        return true;
    }, false);

    private static Task<T> InClipboard<T>(Func<T> read, T fallback)
    {
        _ = ClipboardThread.Value;
        var result = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (!ClipboardJobs.TryAdd(() =>
        {
            try { result.SetResult(read()); }
            catch (Exception error) when (error is ExternalException or ArgumentException or IOException or InvalidOperationException)
            { result.SetResult(fallback); }
        })) return Task.FromResult(fallback);
        return result.Task;
    }

    internal static ClipboardFile FileItem(string path, bool includeThumbnail)
    {
        var name = Limit(Path.GetFileName(path), 140);
        if (name.Length == 0) name = "文件";
        string? icon = null, thumbnail = null;
        if (Path.IsPathFullyQualified(path) && !path.StartsWith(@"\\", StringComparison.Ordinal))
        {
            try
            {
                var info = new FileInfo(path);
                if (info.Exists)
                {
                    if (includeThumbnail && info.Length <= 4 * 1024 * 1024 &&
                        info.Extension.ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".bmp" or ".gif")
                    {
                        using var image = Image.FromFile(path);
                        thumbnail = Thumbnail(image);
                    }
                    using var associated = Icon.ExtractAssociatedIcon(path);
                    using var iconImage = associated?.ToBitmap();
                    if (iconImage != null) icon = Thumbnail(iconImage, 48);
                }
            }
            catch (Exception error) when (error is IOException or ExternalException or ArgumentException or OutOfMemoryException
                or UnauthorizedAccessException or System.Security.SecurityException) { }
        }
        return new ClipboardFile(name, icon, thumbnail);
    }

    internal static string? Thumbnail(Image image, int limit = 192)
    {
        if (image.Width <= 0 || image.Height <= 0 || (long)image.Width * image.Height > 30_000_000) return null;
        var scale = Math.Min(1d, limit / (double)Math.Max(image.Width, image.Height));
        using var reduced = new Bitmap(Math.Max(1, (int)(image.Width * scale)), Math.Max(1, (int)(image.Height * scale)));
        using (var graphics = Graphics.FromImage(reduced))
            graphics.DrawImage(image, 0, 0, reduced.Width, reduced.Height);
        using var buffer = new MemoryStream();
        reduced.Save(buffer, ImageFormat.Png);
        return buffer.Length <= 180000 ? "data:image/png;base64," + Convert.ToBase64String(buffer.ToArray()) : null;
    }

    public static Dictionary<string, object?> Foreground()
    {
        var window = GetForegroundWindow();
        var title = new StringBuilder(257);
        _ = GetWindowText(window, title, title.Capacity);
        _ = GetWindowThreadProcessId(window, out var id);
        string? process = null;
        try { using var owner = Process.GetProcessById((int)id); process = owner.ProcessName; }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException
            or System.ComponentModel.Win32Exception) { }
        return new() { ["window.title"] = title.Length == 0 ? null : title.ToString(), ["window.process"] = process };
    }

    public static Dictionary<string, object?> Power()
    {
        var status = SystemInformation.PowerStatus;
        return new()
        {
            ["power.percent"] = status.BatteryChargeStatus is BatteryChargeStatus.NoSystemBattery or BatteryChargeStatus.Unknown
                ? null : status.BatteryLifePercent * 100d,
            ["power.plugged"] = status.PowerLineStatus == PowerLineStatus.Unknown ? null : status.PowerLineStatus == PowerLineStatus.Online,
            ["power.charging"] = status.BatteryChargeStatus == BatteryChargeStatus.Unknown ? null :
                status.BatteryChargeStatus.HasFlag(BatteryChargeStatus.Charging)
        };
    }

    public static Dictionary<string, object?> Network()
    {
        lock (NetworkGate)
        {
            try
            {
                var adapter = ActiveNetwork();
                if (adapter == null) return new() { ["network.online"] = false };
                var counts = adapter.GetIPStatistics();
                var now = Stopwatch.GetTimestamp();
                double? down = null, up = null;
                if (previousNetwork is { } before && before.Id == adapter.Id)
                {
                    var elapsed = Stopwatch.GetElapsedTime(before.ReadingAt, now).TotalSeconds;
                    if (elapsed < .8) { down = before.Down; up = before.Up; }
                    else
                    {
                        down = Math.Max(0, counts.BytesReceived - before.Received) / elapsed;
                        up = Math.Max(0, counts.BytesSent - before.Sent) / elapsed;
                        previousNetwork = (adapter.Id, now, counts.BytesReceived, counts.BytesSent, down, up);
                    }
                }
                else previousNetwork = (adapter.Id, now, counts.BytesReceived, counts.BytesSent, null, null);
                return new() { ["network.online"] = true, ["network.name"] = adapter.Name,
                    ["network.down"] = down, ["network.up"] = up };
            }
            catch (NetworkInformationException) { return new(); }
        }
    }

    private static NetworkInterface? ActiveNetwork() => NetworkInterface.GetAllNetworkInterfaces().Where(item =>
        item.OperationalStatus == OperationalStatus.Up &&
        item.NetworkInterfaceType is not (NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel))
        .OrderByDescending(item => item.GetIPProperties().GatewayAddresses.Any(entry => UsableGateway(entry.Address)))
        .FirstOrDefault();

    private static bool UsableGateway(IPAddress address) =>
        !IPAddress.IsLoopback(address) && !address.Equals(IPAddress.Any) && !address.Equals(IPAddress.IPv6Any) &&
        !address.IsIPv6Multicast && !address.Equals(IPAddress.Broadcast);

    public static async Task<long?> GatewayLatency(CancellationToken token)
    {
        Task<long?> sample;
        lock (NetworkGate)
        {
            IPAddress? address;
            try
            {
                address = ActiveNetwork()?.GetIPProperties().GatewayAddresses.Select(item => item.Address)
                    .Where(UsableGateway).OrderByDescending(item => item.AddressFamily == AddressFamily.InterNetwork)
                    .FirstOrDefault();
            }
            catch (NetworkInformationException) { address = null; }
            if (address == null)
            {
                previousGateway = null;
                return null;
            }
            if (previousGateway is { } cached && cached.Address.Equals(address) &&
                Stopwatch.GetElapsedTime(cached.Started) < TimeSpan.FromSeconds(4))
                sample = cached.Reading;
            else
            {
                sample = PingGateway(address);
                previousGateway = (address, Stopwatch.GetTimestamp(), sample);
            }
        }
        return await sample.WaitAsync(token);
    }

    private static async Task<long?> PingGateway(IPAddress address)
    {
        using var ping = new Ping();
        try
        {
            var reply = await ping.SendPingAsync(address, 850);
            return reply.Status == IPStatus.Success ? reply.RoundtripTime : null;
        }
        catch (PingException) { return null; }
    }

    private const int RenderAudio = 0;
    private const int CaptureAudio = 1;
    private const int MultimediaRole = 1;

    public static Dictionary<string, object?> Volume(bool microphone = false)
    {
        var key = microphone ? "microphone" : "volume";
        return WithAudioEndpoint<AudioVolume, Dictionary<string, object?>>(microphone ? CaptureAudio : RenderAudio, volume => new()
        {
            [key + ".percent"] = volume.GetMasterVolumeLevelScalar(out var scalar) >= 0 ? 100d * scalar : null,
            [key + ".muted"] = volume.GetMute(out var muted) >= 0 ? muted : null
        }, new());
    }

    public static string? SetVolume(int? percent, bool? muted, bool microphone = false)
    {
        if (!ValidVolumeCommand(percent, muted)) return "音量参数无效。";
        var changed = WithAudioEndpoint<AudioVolume, bool>(microphone ? CaptureAudio : RenderAudio, volume => percent is int level
            ? volume.SetMasterVolumeLevelScalar(level / 100f, IntPtr.Zero) >= 0
            : volume.SetMute(muted!.Value, IntPtr.Zero) >= 0, false);
        return changed ? null : microphone ? "Windows 默认麦克风暂不可用。" : "Windows 默认音频输出设备暂不可用。";
    }

    private static bool ValidVolumeCommand(int? percent, bool? muted) =>
        percent is not (< 0 or > 100) && percent.HasValue != muted.HasValue;

    private static TResult WithAudioEndpoint<TInterface, TResult>(int flow, Func<TInterface, TResult> operation, TResult unavailable)
        where TInterface : class
    {
        AudioEnumerator? enumerator = null;
        AudioDevice? device = null;
        object? endpoint = null;
        try
        {
            var type = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"), true)!;
            enumerator = (AudioEnumerator)Activator.CreateInstance(type)!;
            if (enumerator.GetDefaultAudioEndpoint(flow, MultimediaRole, out device) < 0) return unavailable;
            var id = typeof(TInterface).GUID;
            if (device.Activate(ref id, 23, IntPtr.Zero, out endpoint) < 0 || endpoint is not TInterface target) return unavailable;
            return operation(target);
        }
        catch (Exception error) when (error is COMException or InvalidCastException) { return unavailable; }
        finally
        {
            if (endpoint != null) Marshal.ReleaseComObject(endpoint);
            if (device != null) Marshal.ReleaseComObject(device);
            if (enumerator != null) Marshal.ReleaseComObject(enumerator);
        }
    }

    private static string Limit(string text, int length) => text.Length <= length ? text : text[..length];
    internal sealed record ClipboardFile(string Name, string? Icon, string? Thumbnail);

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface AudioEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, uint mask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out AudioDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface AudioDevice
    {
        [PreserveSig] int Activate(ref Guid id, uint context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object endpoint);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface AudioVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr callback);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr callback);
        [PreserveSig] int GetChannelCount(out uint channels);
        [PreserveSig] int SetMasterVolumeLevel(float level, IntPtr context);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr context);
        [PreserveSig] int GetMasterVolumeLevel(out float level);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint channel, float level, IntPtr context);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, IntPtr context);
        [PreserveSig] int GetChannelVolumeLevel(uint channel, out float level);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool value, IntPtr context);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool value);
    }
}
