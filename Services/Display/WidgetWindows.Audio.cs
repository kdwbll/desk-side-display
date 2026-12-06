using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

static partial class WidgetWindows
{
    private const int ActiveSession = 1;
    private const int ExpiredSession = 2;
    private const int MixerLimit = 16;
    private static readonly object MixerGate = new();

    public sealed record MixerChannel(string Id, string Name, double Percent, bool Muted);
    private sealed record Session(string Instance, string App, string Name, bool Active, SessionVolume Volume);
    private sealed record MixerGroup(string Id, string Name, bool Active, Session[] Sessions);

    public static MixerChannel[] Mixer()
    {
        lock (MixerGate)
            return WithMixer(groups =>
            {
                var result = new List<MixerChannel>();
                foreach (var group in groups)
                {
                    var values = group.Sessions.Select(session =>
                    {
                        var volume = session.Volume;
                        return volume.GetMasterVolume(out var level) >= 0 && volume.GetMute(out var muted) >= 0
                            ? (Value: level, Muted: (bool?)muted) : (Value: 0f, Muted: (bool?)null);
                    }).Where(reading => reading.Muted.HasValue).ToArray();
                    if (values.Length > 0)
                        result.Add(new MixerChannel(group.Id, group.Name, values[0].Value * 100d,
                            values.All(reading => reading.Muted == true)));
                }
                return result.ToArray();
            }, []);
    }

    public static string? SetMixer(string? appId, int? percent, bool? muted)
    {
        if (appId is not { Length: 24 } || !appId.All(Uri.IsHexDigit) || !ValidVolumeCommand(percent, muted))
            return "应用音量参数无效。";
        lock (MixerGate)
            return WithMixer<string?>(groups =>
            {
                var group = groups.FirstOrDefault(item => item.Id == appId);
                if (group == null) return "音频会话已变化，请刷新后重试。";
                var changed = 0;
                foreach (var session in group.Sessions)
                {
                    var result = percent is int level
                        ? session.Volume.SetMasterVolume(level / 100f, IntPtr.Zero)
                        : session.Volume.SetMute(muted!.Value, IntPtr.Zero);
                    if (result >= 0) changed++;
                }
                return changed == group.Sessions.Length ? null : changed > 0
                    ? "部分音频会话未能更新。" : "此应用的音量暂不可调节。";
            }, "Windows 混音器暂不可用。");
    }

    private static T WithMixer<T>(Func<MixerGroup[], T> operation, T unavailable) =>
        WithAudioEndpoint<AudioSessionManager, T>(RenderAudio, manager =>
        {
            SessionEnumerator? enumerator = null;
            var references = new List<object>();
            try
            {
                if (manager.GetSessionEnumerator(out enumerator) < 0 || enumerator.GetCount(out var count) < 0)
                    return unavailable;
                var sessions = new List<Session>();
                var apps = new Dictionary<uint, (string Key, string Name)>();
                for (var i = 0; i < Math.Min(count, 256); i++)
                {
                    if (enumerator.GetSession(i, out var instance) < 0 || instance == null) continue;
                    references.Add(instance);
                    if (instance is not SessionControl control || instance is not SessionVolume volume ||
                        control.GetState(out var state) < 0 || state == ExpiredSession ||
                        control.GetSessionInstanceIdentifier(out var id) < 0 || string.IsNullOrEmpty(id))
                        continue;
                    var system = control.IsSystemSoundsSession() == 0;
                    if (control.GetProcessId(out var pid) < 0 && !system) continue;
                    var app = (Key: "system", Name: "系统声音");
                    if (!system && !apps.TryGetValue(pid, out app))
                    {
                        control.GetDisplayName(out var label);
                        apps[pid] = app = AudioApp(pid, label);
                    }
                    sessions.Add(new Session(id, app.Key, app.Name, state == ActiveSession, volume));
                }
                var groups = sessions.GroupBy(session => session.App, StringComparer.OrdinalIgnoreCase).Select(group =>
                {
                    var members = group.OrderByDescending(session => session.Active)
                        .ThenBy(session => session.Instance, StringComparer.Ordinal).ToArray();
                    var instanceIds = string.Join('\0', members.Select(item => item.Instance).Order(StringComparer.Ordinal));
                    var id = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(instanceIds)).AsSpan(0, 12));
                    return new MixerGroup(id, members[0].Name, members[0].Active, members);
                }).OrderByDescending(group => group.Active).ThenBy(group => group.Name, StringComparer.CurrentCulture)
                    .ThenBy(group => group.Id, StringComparer.Ordinal).Take(MixerLimit)
                    .OrderBy(group => group.Name, StringComparer.CurrentCulture).ThenBy(group => group.Id, StringComparer.Ordinal)
                    .ToArray();
                return operation(groups);
            }
            finally
            {
                foreach (var reference in references) Marshal.ReleaseComObject(reference);
                if (enumerator != null) Marshal.ReleaseComObject(enumerator);
            }
        }, unavailable);

    private static (string Key, string Name) AudioApp(uint pid, string? label)
    {
        var sessionName = AudioName(label);
        var name = sessionName;
        var key = $"process:{pid}";
        try
        {
            using var process = Process.GetProcessById(checked((int)pid));
            name ??= AudioName(process.ProcessName);
            if (process.MainModule is { } executable)
            {
                key = executable.FileName;
                if (sessionName == null)
                    name = AudioName(executable.FileVersionInfo.ProductName) ?? name;
            }
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or Win32Exception or OverflowException) { }
        return (key, name ?? "音频应用");
    }

    private static string? AudioName(string? value)
    {
        var name = value?.Trim();
        return string.IsNullOrEmpty(name) || name[0] == '@' || name.IndexOfAny(['\\', '/', '\r', '\n']) >= 0
            ? null : Limit(name, 54);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface AudioSessionManager
    {
        [PreserveSig] int GetAudioSessionControl(IntPtr guid, uint flags, out IntPtr control);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr guid, uint flags, out IntPtr volume);
        [PreserveSig] int GetSessionEnumerator(out SessionEnumerator enumerator);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface SessionEnumerator
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    // The entries preceding GetSessionIdentifier are inherited from IAudioSessionControl.
    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface SessionControl
    {
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr context);
        [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr context);
        [PreserveSig] int GetGroupingParam(out Guid group);
        [PreserveSig] int SetGroupingParam(ref Guid group, IntPtr context);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr events);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr events);
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetProcessId(out uint pid);
        [PreserveSig] int IsSystemSoundsSession();
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface SessionVolume
    {
        [PreserveSig] int SetMasterVolume(float level, IntPtr context);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr context);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
}
