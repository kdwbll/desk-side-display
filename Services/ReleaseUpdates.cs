using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json.Serialization;

sealed record ReleaseNotice(string Version, string Url);
sealed record ReleaseCheck(string CurrentVersion, ReleaseNotice? Available, bool Failed = false);
sealed record ReleaseAsset(string Name);
sealed record GitHubRelease(
    [property: JsonPropertyName("tag_name")] string Tag,
    bool Draft, bool Prerelease, ReleaseAsset[] Assets);

sealed class ReleaseUpdates
{
    private const string Repository = "kdwbll/desk-side-display";
    private static readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(6) };
    private readonly object gate = new();
    private Task<ReleaseCheck>? latest;
    private DateTimeOffset checkedAt;
    private readonly string version = typeof(ReleaseUpdates).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+', 2)[0] ?? "";

    static ReleaseUpdates() => http.DefaultRequestHeaders.UserAgent.ParseAdd("DeskSideDisplay");

    public Task<ReleaseCheck> CheckAsync(bool refresh = false)
    {
        lock (gate)
        {
            var now = DateTimeOffset.UtcNow;
            if (latest != null && (!latest.IsCompleted || (!refresh && now - checkedAt < TimeSpan.FromHours(3))))
                return latest;
            checkedAt = now;
            return latest = FindAsync();
        }
    }

    private async Task<ReleaseCheck> FindAsync()
    {
        try
        {
            var releases = await http.GetFromJsonAsync<GitHubRelease[]>(
                $"https://api.github.com/repos/{Repository}/releases?per_page=30");
            return new(version, FindNewer(version, releases ?? []));
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException)
        {
            return new(version, null, Failed: true);
        }
    }

    internal static ReleaseNotice? FindNewer(string installed, IEnumerable<GitHubRelease> releases)
    {
        var current = Parse(installed);
        if (current == null) return null;
        var (core, revision) = current.Value;
        var iphone = revision > 0;
        var assetName = iphone ? "DeskSideDisplay-iPhone-win-x64.exe" : "DeskSideDisplay-win-x64.exe";
        var newer = releases.Where(entry => !entry.Draft && entry.Prerelease == iphone &&
                entry.Tag?.StartsWith('v') == true && entry.Assets?.Any(asset => asset.Name == assetName) == true)
            .Select(entry => (entry.Tag, Number: Parse(entry.Tag[1..])))
            .Where(entry => entry.Number is { } number && (number.IPhoneRevision > 0) == iphone &&
                (number.Core > core || number.Core == core && number.IPhoneRevision > revision))
            .OrderByDescending(entry => entry.Number!.Value.Core)
            .ThenByDescending(entry => entry.Number!.Value.IPhoneRevision)
            .FirstOrDefault();
        return newer.Tag == null ? null : new ReleaseNotice(newer.Tag, $"https://github.com/{Repository}/releases/tag/{newer.Tag}");
    }

    private static (Version Core, int IPhoneRevision)? Parse(string value)
    {
        var parts = value.Split('-', 2);
        if (!Version.TryParse(parts[0], out var core) || core.Build < 0 || core.Revision != -1 ||
            core.ToString(3) != parts[0]) return null;
        if (parts.Length == 1) return (core, 0);
        const string prefix = "iphone.";
        return parts[1].StartsWith(prefix, StringComparison.Ordinal) &&
            int.TryParse(parts[1][prefix.Length..], out var revision) && revision > 0 &&
            parts[1] == prefix + revision ? (core, revision) : null;
    }
}
