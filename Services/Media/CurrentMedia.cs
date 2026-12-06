using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using MediaManager = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager;
using MediaSession = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;

sealed record CurrentMediaReading(string? Id, MusicState State)
{
    public double? PositionMs()
    {
        if (State.PositionMs is not double position) return null;
        var elapsed = State.Playing && State.SampledAt != 0
            ? Math.Clamp(Stopwatch.GetElapsedTime(State.SampledAt).TotalMilliseconds, 0, 5000) * State.Rate : 0;
        return Math.Min(State.DurationMs ?? double.MaxValue, position + elapsed);
    }
}

sealed class CurrentMedia(ILogger<CurrentMedia> logger) : BackgroundService
{
    private CurrentMediaReading reading = new(null, new());
    private MediaManager? manager;

    public CurrentMediaReading Read() => Volatile.Read(ref reading);

    protected override async Task ExecuteAsync(CancellationToken token)
    {
        string? appId = null;
        MusicSession? sampler = null;
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(280));
        do
        {
            try
            {
                var currentManager = Volatile.Read(ref manager) ?? await MediaManager.RequestAsync().AsTask(token);
                Volatile.Write(ref manager, currentManager);
                var session = currentManager.GetCurrentSession();
                var next = session?.SourceAppUserModelId;
                if (next != appId || sampler == null)
                {
                    appId = next;
                    sampler = new MusicSession(next == null ? "Windows" : MusicPlayers.Identify(next) ?? "Windows", logger);
                    Volatile.Write(ref reading, new CurrentMediaReading(null, new()));
                }
                var state = await sampler.SampleAsync(session, token);
                Volatile.Write(ref reading, new CurrentMediaReading(
                    appId != null && state.Song != null ? Key(appId, state.Song) : null, state));
            }
            catch (Exception error) when (!token.IsCancellationRequested)
            {
                if (Read().State.Status != "error") logger.LogDebug(error, "Could not read the active Windows media session");
                Volatile.Write(ref reading, new CurrentMediaReading(null, new MusicState(Status: "error")));
                Volatile.Write(ref manager, null);
                sampler = null;
            }
        } while (await timer.WaitForNextTickAsync(token));
    }

    public async Task<string?> SeekAsync(string? itemId, long positionMs, CancellationToken token)
    {
        var snapshot = Read();
        if (itemId == null || snapshot.Id != itemId) return "媒体已切换，请重试。";
        if (!snapshot.State.CanSeek || snapshot.State.Session is not { } sampled || positionMs < 0)
            return "当前播放器未开放进度调整。";

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(2));
        try
        {
            var currentManager = Volatile.Read(ref manager);
            var session = currentManager?.GetCurrentSession();
            if (session == null || session.SourceAppUserModelId != sampled.SourceAppUserModelId)
                return "媒体已切换，请重试。";
            var media = await session.TryGetMediaPropertiesAsync().AsTask(timeout.Token);
            if (media == null || Key(session.SourceAppUserModelId, Song.Create(media.Title, media.Artist ?? "", media.AlbumTitle ?? "")) != itemId ||
                Read().Id != itemId || currentManager?.GetCurrentSession()?.SourceAppUserModelId != session.SourceAppUserModelId)
                return "媒体已切换，请重试。";

            var timeline = session.GetTimelineProperties();
            if (timeline.EndTime <= timeline.StartTime || !session.GetPlaybackInfo().Controls.IsPlaybackPositionEnabled)
                return "当前播放器未开放进度调整。";
            var min = Math.Max(timeline.StartTime.Ticks, timeline.MinSeekTime.Ticks);
            var max = timeline.MaxSeekTime > timeline.MinSeekTime
                ? Math.Min(timeline.EndTime.Ticks, timeline.MaxSeekTime.Ticks) : timeline.EndTime.Ticks;
            var durationMs = (timeline.EndTime - timeline.StartTime).Ticks / TimeSpan.TicksPerMillisecond;
            var ticks = timeline.StartTime.Ticks + Math.Min(positionMs, durationMs) * TimeSpan.TicksPerMillisecond;
            if (min <= max && await session.TryChangePlaybackPositionAsync(Math.Clamp(ticks, min, max)).AsTask(timeout.Token))
                return null;
        }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            logger.LogDebug(error, "Could not seek the active Windows media session");
        }
        return "当前播放器无法调整进度。";
    }

    private static string Key(string appId, Song item) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(appId + '\0' + item.Id)));
}
