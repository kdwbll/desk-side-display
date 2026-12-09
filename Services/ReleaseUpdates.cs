using System.Net.Http.Json;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json.Serialization;

sealed record ReleaseNotice(string Version, string Url, bool CanInstall);
sealed record ReleaseCheck(string CurrentVersion, ReleaseNotice? Available, bool Failed = false);
sealed record ReleaseAsset(string Name, long Size, string? Digest);
sealed record ReleaseInstall(string? Error = null, string? Message = null);
sealed record GitHubRelease(
    [property: JsonPropertyName("tag_name")] string Tag,
    bool Draft, bool Prerelease, ReleaseAsset[] Assets);

sealed class ReleaseUpdates
{
    private const string Repository = "kdwbll/desk-side-display";
    private const long MaxDownloadBytes = 256L * 1024 * 1024;
    private static readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(6) };
    private static readonly HttpClient download = new(new HttpClientHandler { AllowAutoRedirect = false });
    private readonly object gate = new();
    private readonly SemaphoreSlim installGate = new(1, 1);
    private Task<(Offer? Available, bool Failed)>? latest;
    private DateTimeOffset checkedAt;
    private readonly string version = typeof(ReleaseUpdates).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+', 2)[0] ?? "";

    private sealed record Offer(string Tag, ReleaseAsset Asset)
    {
        public ReleaseNotice Notice => new(Tag, $"https://github.com/{Repository}/releases/tag/{Tag}",
            Asset.Size is > 0 and <= MaxDownloadBytes && Hash is not null);
        public string? Hash => Asset.Digest is { Length: 71 } digest && digest.StartsWith("sha256:", StringComparison.Ordinal) &&
            digest[7..].All(Uri.IsHexDigit) ? digest[7..] : null;
        public Uri DownloadUrl => new($"https://github.com/{Repository}/releases/download/{Tag}/{Asset.Name}");
    }

    static ReleaseUpdates()
    {
        http.DefaultRequestHeaders.UserAgent.ParseAdd("DeskSideDisplay");
        download.DefaultRequestHeaders.UserAgent.ParseAdd("DeskSideDisplay");
    }

    public async Task<ReleaseCheck> CheckAsync(bool refresh = false)
    {
        var (available, failed) = await LookupAsync(refresh);
        return new(version, available?.Notice, failed);
    }

    private Task<(Offer? Available, bool Failed)> LookupAsync(bool refresh = false)
    {
        lock (gate)
        {
            var now = DateTimeOffset.UtcNow;
            if (latest != null && (!latest.IsCompleted || (!refresh && now - checkedAt <
                (latest.IsCompletedSuccessfully && latest.Result.Failed ? TimeSpan.FromMinutes(1) : TimeSpan.FromHours(3)))))
                return latest;
            checkedAt = now;
            return latest = FindAsync();
        }
    }

    private async Task<(Offer? Available, bool Failed)> FindAsync()
    {
        try
        {
            var releases = await http.GetFromJsonAsync<GitHubRelease[]>(
                $"https://api.github.com/repos/{Repository}/releases?per_page=30");
            return (FindOffer(version, releases ?? []), false);
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException)
        {
            return (null, true);
        }
    }

    public async Task<ReleaseInstall> InstallAsync(string requestedVersion, CancellationToken stopping)
    {
        if (!await installGate.WaitAsync(0, stopping)) return new("busy", "正在更新，请稍候。");
        string? staging = null;
        var handoff = false;
        try
        {
            var (offer, failed) = await LookupAsync();
            if (failed) return new("network");
            if (offer is null || offer.Tag != requestedVersion) return new("stale", "可更新版本已变化，请重新检查更新。");
            if (!offer.Notice.CanInstall || offer.Hash is not { } digest)
                return new("invalid", "发行包缺少有效的校验信息，可以在 GitHub 查看该版本。");

            var executable = Environment.ProcessPath ?? throw new IOException("The installation could not be located.");
            var stamp = Guid.NewGuid();
            staging = UpdateInstaller.StagingPath(executable, stamp);
            Directory.CreateDirectory(staging);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stopping);
            timeout.CancelAfter(TimeSpan.FromMinutes(3));
            await DownloadAsync(download, offer.DownloadUrl, Path.Combine(staging, UpdateInstaller.PayloadName), offer.Asset.Size, digest, timeout.Token);
            UpdateInstaller.StartHelper(executable, staging, stamp, digest);
            handoff = true;
            return new();
        }
        catch (InvalidDataException)
        {
            return new("invalid", "下载文件的 SHA-256 或大小与发行记录不一致，请重新检查更新。");
        }
        catch (Exception error) when (error is HttpRequestException or HttpIOException or OperationCanceledException)
        {
            return new("network");
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception)
        {
            return new("install", "无法在程序所在目录准备更新，请检查目录写入权限和磁盘空间后重试。");
        }
        finally
        {
            if (!handoff)
            {
                if (staging is not null) UpdateInstaller.Clean(staging);
                installGate.Release();
            }
        }
    }

    internal static async Task DownloadAsync(HttpClient client, Uri url, string destination, long expectedSize,
        string digest, CancellationToken token)
    {
        for (var hop = 0; hop < 5; hop++)
        {
            using var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token);
            if ((int)response.StatusCode is 301 or 302 or 303 or 307 or 308)
            {
                if (response.Headers.Location is not { } next || !Uri.TryCreate(url, next, out var redirect) ||
                    redirect.Scheme != Uri.UriSchemeHttps || !redirect.IsDefaultPort || redirect.UserInfo.Length != 0 ||
                    redirect.Host is not ("github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                    throw new HttpRequestException("Invalid release redirect.");
                url = redirect;
                continue;
            }
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength is long length && length != expectedSize) throw new InvalidDataException();
            await using var input = await response.Content.ReadAsStreamAsync(token);
            await using var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var buffer = new byte[65536];
            long received = 0;
            for (var count = await input.ReadAsync(buffer, token); count > 0; count = await input.ReadAsync(buffer, token))
            {
                received += count;
                if (received > expectedSize) throw new InvalidDataException();
                hash.AppendData(buffer, 0, count);
                await output.WriteAsync(buffer.AsMemory(0, count), token);
            }
            if (received != expectedSize || !Convert.ToHexString(hash.GetHashAndReset()).Equals(digest, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException();
            return;
        }
        throw new HttpRequestException("Too many release redirects.");
    }

    internal static ReleaseNotice? FindNewer(string installed, IEnumerable<GitHubRelease> releases) => FindOffer(installed, releases)?.Notice;

    private static Offer? FindOffer(string installed, IEnumerable<GitHubRelease> releases)
    {
        var current = Parse(installed);
        if (current == null) return null;
        var (core, revision) = current.Value;
        var iphone = revision > 0;
        var assetName = iphone ? "DeskSideDisplay-iPhone-win-x64.exe" : "DeskSideDisplay-win-x64.exe";
        var newer = releases.Where(entry => !entry.Draft && entry.Prerelease == iphone &&
                entry.Tag?.StartsWith('v') == true && entry.Assets?.Any(asset => asset.Name == assetName) == true)
            .Select(entry => (entry.Tag, Number: Parse(entry.Tag[1..]), Asset: entry.Assets.First(asset => asset.Name == assetName)))
            .Where(entry => entry.Number is { } number && (number.IPhoneRevision > 0) == iphone &&
                (number.Core > core || number.Core == core && number.IPhoneRevision > revision))
            .OrderByDescending(entry => entry.Number!.Value.Core)
            .ThenByDescending(entry => entry.Number!.Value.IPhoneRevision)
            .FirstOrDefault();
        return newer.Tag == null ? null : new Offer(newer.Tag, newer.Asset);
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
