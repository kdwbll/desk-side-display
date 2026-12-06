using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.RegularExpressions;

sealed partial record WirelessDevice(string Id, string? Address = null)
{
    private const string ServiceSuffix = "._adb-tls-connect._tcp";

    public bool Matches(string serial)
    {
        if (serial == Address) return true;
        if (serial.EndsWith(".local", StringComparison.Ordinal)) serial = serial[..^6];
        if (!serial.EndsWith(ServiceSuffix, StringComparison.Ordinal)) return false;
        var instance = serial[..^ServiceSuffix.Length];
        var expected = ServiceName(Id);
        return instance == expected || instance.StartsWith(expected + "-", StringComparison.Ordinal);
    }

    public bool MatchesId(string property) =>
        property.Length > 0 && ServiceName(property) == ServiceName(Id);

    public string? FindAdvertisedSerial(string output, string? address = null)
    {
        foreach (var service in ReadAdvertisements(output))
        {
            if (service.Type != "_adb-tls-connect._tcp" || (address != null && service.Address != address) ||
                !service.Instance.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_'))
                continue;

            // Connecting by the service name keeps the paired device identity in ADB's device list.
            var serial = service.Instance + ServiceSuffix;
            if (Matches(serial)) return serial;
        }
        return null;
    }

    public static string[] PairingAddresses(string output) => ReadAdvertisements(output)
        .Where(service => service.Type == "_adb-tls-pairing._tcp")
        .Select(service => service.Address).Distinct().Order(StringComparer.Ordinal).ToArray();

    private static IEnumerable<(string Instance, string Type, string Address)> ReadAdvertisements(string output)
    {
        foreach (var line in output.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var fields = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (fields.Length == 3 && LocalAddress(fields[2]) is { } address)
                yield return (fields[0], fields[1].TrimEnd('.'), address);
        }
    }

    private static string ServiceName(string id) => id.StartsWith("adb-", StringComparison.Ordinal) ? id : "adb-" + id;

    public static string? LocalAddress(string? input)
    {
        if (input?.Trim() is not { } value || !IPEndPoint.TryParse(value, out var endpoint) ||
            endpoint.AddressFamily != AddressFamily.InterNetwork || endpoint.Port == 0 || endpoint.ToString() != value)
            return null;
        var bytes = endpoint.Address.GetAddressBytes();
        return bytes[0] == 10 || bytes[0] == 172 && bytes[1] is >= 16 and <= 31 ||
            bytes[0] == 192 && bytes[1] == 168 ? value : null;
    }

    public static WirelessDevice? FromPairingResult(string output)
    {
        var match = PairingResult().Match(output);
        return match.Success ? new WirelessDevice(match.Groups[1].Value) : null;
    }

    public static WirelessDevice? Read(string path)
    {
        if (!File.Exists(path)) return null;
        try
        {
            var saved = JsonSerializer.Deserialize<WirelessDevice>(File.ReadAllText(path));
            return saved is { Id.Length: > 0 and <= 128 } && (saved.Address == null || LocalAddress(saved.Address) != null)
                ? saved : null;
        }
        catch (JsonException) { return null; }
    }

    [GeneratedRegex(@"Successfully paired to [^\r\n]+ \[guid=([a-zA-Z0-9_-]{1,128})\]")]
    private static partial Regex PairingResult();
}
