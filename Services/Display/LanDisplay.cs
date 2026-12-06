using System.Buffers.Binary;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

sealed record LanNetwork(IPAddress Address, int PrefixLength, string Name)
{
    public bool Includes(IPAddress? peer)
    {
        if (peer == null || !IsPrivate(peer)) return false;
        var mask = uint.MaxValue << (32 - PrefixLength);
        return (Number(peer) & mask) == (Number(Address) & mask);
    }

    public static LanNetwork[] Available() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(adapter => adapter.OperationalStatus == OperationalStatus.Up &&
            adapter.NetworkInterfaceType is NetworkInterfaceType.Ethernet or NetworkInterfaceType.Wireless80211)
        .SelectMany(adapter => adapter.GetIPProperties().UnicastAddresses
            .Where(entry => IsPrivate(entry.Address) && entry.PrefixLength is > 0 and <= 32)
            .Select(entry => new LanNetwork(entry.Address, entry.PrefixLength, adapter.Name)))
        .DistinctBy(network => network.Address).ToArray();

    private static uint Number(IPAddress address) => BinaryPrimitives.ReadUInt32BigEndian(address.GetAddressBytes());

    private static bool IsPrivate(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var bytes = address.GetAddressBytes();
        return bytes[0] == 10 || bytes[0] == 172 && bytes[1] is >= 16 and <= 31 ||
            bytes[0] == 192 && bytes[1] == 168;
    }
}

sealed record LanAccess(string Address, string Key)
{
    public string Origin => $"http://{Address}:{LanDisplay.Port}";
    public string PairingUrl => Origin + "/#" + Key;

    public bool Accepts(string? key) =>
        key?.Length == Key.Length && CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(Key));
}

sealed class LanDisplay
{
    public const int Port = 8767;
    public const string Cookie = "DeskSideDisplayLan";
    private const string Endpoint = "Endpoints:PhoneLan:Url";
    private readonly object gate = new();
    private readonly string path;
    private readonly ListenerConfiguration listener = new();
    private (LanAccess Access, LanNetwork Network)? active;
    public IConfiguration Configuration { get; }

    public LanDisplay(string dataPath)
    {
        path = Path.Combine(dataPath, "lan-display.json");
        Configuration = new ConfigurationBuilder().Add(listener).Build();
        if (!File.Exists(path)) return;
        try
        {
            var saved = JsonSerializer.Deserialize<LanAccess>(File.ReadAllText(path));
            if (saved?.Key is { Length: 32 } key && key.All(char.IsAsciiHexDigit) &&
                LanNetwork.Available().FirstOrDefault(network => network.Address.ToString() == saved.Address) is { } network)
            {
                active = (saved, network);
            }
        }
        catch (JsonException) { }
    }

    public LanAccess? Current()
    {
        lock (gate) return active?.Access;
    }

    public void StartSaved()
    {
        lock (gate) listener.SetUrl(active?.Access.Origin);
    }

    public bool SetAddress(string? address)
    {
        var network = address == null ? null :
            LanNetwork.Available().FirstOrDefault(option => option.Address.ToString() == address);
        if (address != null && network == null) return false;
        lock (gate)
        {
            if (active?.Access.Address == address) return true;
            var next = network == null ? null : new LanAccess(address!, Convert.ToHexString(RandomNumberGenerator.GetBytes(16)));
            PanelSettings.Save(path, JsonSerializer.SerializeToUtf8Bytes(next));
            active = next == null ? null : (next, network!);
            listener.SetUrl(next?.Origin);
            return true;
        }
    }

    public LanAccess? AccessFor(HttpContext context)
    {
        lock (gate)
        {
            if (active is not { } current || context.Request.Host.Port != Port ||
                context.Request.Host.Host != current.Access.Address ||
                !current.Network.Address.Equals(context.Connection.LocalIpAddress) ||
                !current.Network.Includes(context.Connection.RemoteIpAddress))
                return null;
            return current.Access;
        }
    }

    private sealed class ListenerConfiguration : ConfigurationProvider, IConfigurationSource
    {
        public IConfigurationProvider Build(IConfigurationBuilder builder) => this;

        public void SetUrl(string? url)
        {
            Data = url == null ? new Dictionary<string, string?>() : new Dictionary<string, string?> { [Endpoint] = url };
            OnReload();
        }
    }
}
