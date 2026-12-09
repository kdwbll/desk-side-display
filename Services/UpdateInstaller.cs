using System.Diagnostics;
using System.Security.Cryptography;

static class UpdateInstaller
{
    public const string PayloadName = "new.exe";
    private const string HelperName = "apply.exe";
    private const string BackupName = "previous.exe";
    private const string HelperSwitch = "--apply-desk-side-update";
    private const string ReadySwitch = "--desk-side-update-ready";

    public static string StagingPath(string target, Guid stamp) =>
        Path.Combine(Path.GetDirectoryName(target)!, ".deskside-update-" + stamp.ToString("N"));

    public static void StartHelper(string target, string staging, Guid stamp, string digest)
    {
        var helper = Path.Combine(staging, HelperName);
        File.Copy(target, helper);
        using var process = Start(helper, HelperSwitch, target, stamp.ToString("N"), Environment.ProcessId.ToString(), digest);
    }

    public static bool TryRun(string[] args)
    {
        if (args.FirstOrDefault() != HelperSwitch) return false;
        if (args.Length != 5 || !Guid.TryParseExact(args[2], "N", out var stamp) ||
            !int.TryParse(args[3], out var parent) || parent <= 0 || args[4].Length != 64 || !args[4].All(Uri.IsHexDigit) ||
            !Path.IsPathFullyQualified(args[1])) return true;

        var target = Path.GetFullPath(args[1]);
        var staging = StagingPath(target, stamp);
        if (!string.Equals(Environment.ProcessPath, Path.Combine(staging, HelperName), StringComparison.OrdinalIgnoreCase)) return true;
        var warning = Apply(target, staging, stamp, parent, args[4]);
        if (warning is not null) System.Windows.Forms.MessageBox.Show(warning, "桌面副屏更新");
        return true;
    }

    internal static string? Apply(string target, string staging, Guid stamp, int parent, string digest)
    {
        var payload = Path.Combine(staging, PayloadName);
        var backup = Path.Combine(staging, BackupName);
        var originalExited = false;
        try
        {
            using (var running = FindProcess(parent))
            {
                if (running is not null && !running.WaitForExit(30000)) return "旧版副屏仍在运行，未应用更新。请退出后重试。";
            }
            originalExited = true;
            using (var stream = File.OpenRead(payload))
            {
                if (!Convert.ToHexString(SHA256.HashData(stream)).Equals(digest, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("The staged update has changed.");
            }
            using var ready = new EventWaitHandle(false, EventResetMode.ManualReset, ReadyName(stamp));
            Replace(payload, target, backup);
            using var upgraded = Start(target, ReadySwitch, stamp.ToString("N"), Environment.ProcessId.ToString());
            for (var i = 0; i < 60 && !upgraded.HasExited; i++)
                if (ready.WaitOne(500) && !upgraded.HasExited) return null;

            if (!upgraded.HasExited)
            {
                upgraded.Kill();
                if (!upgraded.WaitForExit(5000)) throw new IOException("The new process did not exit.");
            }
            throw new IOException("The new version did not start.");
        }
        catch (Exception error) when (error is IOException or InvalidDataException or UnauthorizedAccessException or
            InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            try
            {
                if (File.Exists(backup))
                {
                    if (File.Exists(target)) Replace(backup, target, null);
                    else File.Move(backup, target);
                }
                if (originalExited)
                {
                    using var restarted = Start(target, ReadySwitch, stamp.ToString("N"), Environment.ProcessId.ToString());
                }
                return "更新未完成，已保留原程序和配置。";
            }
            catch (Exception restoreError) when (restoreError is IOException or UnauthorizedAccessException or
                InvalidOperationException or System.ComponentModel.Win32Exception)
            {
                return File.Exists(backup) ? $"更新未完成。旧程序备份在 {backup}。" : "更新未完成，请从原快捷方式重新打开副屏。";
            }
        }
    }

    public static string[] ReadStartupArguments(string[] args, out Action? onReady)
    {
        onReady = null;
        if (args.Length != 3 || args[0] != ReadySwitch || !Guid.TryParseExact(args[1], "N", out var stamp) ||
            !int.TryParse(args[2], out var helperPid) || helperPid <= 0 || Environment.ProcessPath is not { } target) return args;
        onReady = () =>
        {
            if (EventWaitHandle.TryOpenExisting(ReadyName(stamp), out var ready))
            {
                using (ready) ready.Set();
            }
            _ = WaitAndCleanAsync(helperPid, StagingPath(target, stamp));
        };
        return [];
    }

    private static async Task WaitAndCleanAsync(int helperPid, string staging)
    {
        using (var helper = FindProcess(helperPid))
        {
            if (helper is not null)
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(2));
                try { await helper.WaitForExitAsync(timeout.Token); }
                catch (OperationCanceledException) { return; }
                catch (InvalidOperationException) { }
            }
        }
        for (var attempt = 0; attempt < 16 && !Clean(staging); attempt++) await Task.Delay(250);
    }

    private static string ReadyName(Guid stamp) => @"Local\DeskSideDisplay-Update-" + stamp.ToString("N");

    private static void Replace(string source, string target, string? backup)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                File.Replace(source, target, backup);
                return;
            }
            catch (Exception error) when (attempt < 12 &&
                (error is UnauthorizedAccessException || error is IOException && (error.HResult & 0xffff) is 5 or 32 or 33))
            {
                // Windows can briefly hold a downloaded executable open while checking it.
                Thread.Sleep(250);
            }
        }
    }

    private static Process? FindProcess(int pid)
    {
        try { return Process.GetProcessById(pid); }
        catch (ArgumentException) { return null; }
    }

    private static Process Start(string executable, params string[] arguments)
    {
        var start = new ProcessStartInfo(executable) { WorkingDirectory = Path.GetDirectoryName(executable)!, UseShellExecute = false, CreateNoWindow = true };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        return Process.Start(start) ?? throw new IOException("The executable could not be started.");
    }

    public static bool Clean(string staging)
    {
        if (!Directory.Exists(staging)) return true;
        try
        {
            foreach (var name in new[] { PayloadName, HelperName, BackupName }) File.Delete(Path.Combine(staging, name));
            Directory.Delete(staging);
            return true;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return false; }
    }
}
