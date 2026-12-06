using System.Diagnostics;
using System.Runtime.InteropServices;

sealed class DiskIoCounters : IDisposable
{
    private const uint FormatDouble = 0x200;
    private IntPtr query;
    private IntPtr read;
    private IntPtr write;
    private long attemptedAt;

    // PDH computes rates from two samples taken against the same query.
    public void Sample(Dictionary<string, double?> values)
    {
        if (query == IntPtr.Zero && (attemptedAt == 0 || Stopwatch.GetElapsedTime(attemptedAt) > TimeSpan.FromMinutes(1)))
            Open();
        if (query == IntPtr.Zero) return;
        if (PdhCollectQueryData(query) != 0)
        {
            Dispose();
            attemptedAt = Stopwatch.GetTimestamp();
            return;
        }
        values["disk.read"] = Rate(read);
        values["disk.write"] = Rate(write);
    }

    private void Open()
    {
        attemptedAt = Stopwatch.GetTimestamp();
        if (PdhOpenQuery(null, IntPtr.Zero, out query) != 0)
        {
            query = IntPtr.Zero;
            return;
        }
        read = Add(@"\PhysicalDisk(_Total)\Disk Read Bytes/sec");
        write = Add(@"\PhysicalDisk(_Total)\Disk Write Bytes/sec");
        if (read == IntPtr.Zero && write == IntPtr.Zero) Dispose();
    }

    private IntPtr Add(string path) => PdhAddEnglishCounter(query, path, IntPtr.Zero, out var counter) == 0
        ? counter : IntPtr.Zero;

    private static double? Rate(IntPtr counter) => counter != IntPtr.Zero &&
        PdhGetFormattedCounterValue(counter, FormatDouble, IntPtr.Zero, out var data) == 0 &&
        data.Status is 0 or 1 && double.IsFinite(data.Number) && data.Number >= 0 ? data.Number : null;

    public void Dispose()
    {
        if (query != IntPtr.Zero) _ = PdhCloseQuery(query);
        query = read = write = IntPtr.Zero;
    }

    [StructLayout(LayoutKind.Explicit, Size = 16)]
    private struct CounterValue
    {
        [FieldOffset(0)] public uint Status;
        [FieldOffset(8)] public double Number;
    }

    [DllImport("pdh.dll", EntryPoint = "PdhOpenQueryW", CharSet = CharSet.Unicode)]
    private static extern uint PdhOpenQuery(string? source, IntPtr data, out IntPtr query);
    [DllImport("pdh.dll", EntryPoint = "PdhAddEnglishCounterW", CharSet = CharSet.Unicode)]
    private static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr data, out IntPtr counter);
    [DllImport("pdh.dll")] private static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll")] private static extern uint PdhGetFormattedCounterValue(IntPtr counter, uint format, IntPtr type, out CounterValue value);
    [DllImport("pdh.dll")] private static extern uint PdhCloseQuery(IntPtr query);
}
