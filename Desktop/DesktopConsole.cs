using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class DesktopConsole : Form
{
    private readonly Uri address;
    private readonly string profile;
    private readonly EventWaitHandle showRequested;
    private readonly CancellationToken stopping;
    private Action? onReady;
    private readonly ContextMenuStrip trayMenu = new();
    private readonly NotifyIcon tray;
    private readonly Label loading = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Text = "正在打开控制台…" };
    private readonly WebView2 view = new() { Dock = DockStyle.Fill, Visible = false };
    private RegisteredWaitHandle? activation;
    private CancellationTokenRegistration shutdown;
    private bool exitRequested;
    private bool loaded;
    private bool checkOnLoad;

    private DesktopConsole(Uri address, string profile, EventWaitHandle showRequested, CancellationToken stopping, Icon icon, Action? onReady)
    {
        this.address = address;
        this.profile = profile;
        this.showRequested = showRequested;
        this.stopping = stopping;
        this.onReady = onReady;
        Text = "桌面副屏";
        Icon = icon;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1140, 780);
        MinimumSize = new Size(650, 450);
        Controls.Add(view);
        Controls.Add(loading);

        trayMenu.Items.Add("打开控制台", null, (_, _) => ShowConsole());
        trayMenu.Items.Add("检查更新", null, (_, _) => RequestUpdate());
        trayMenu.Items.Add(new ToolStripSeparator());
        trayMenu.Items.Add("退出桌面副屏", null, (_, _) => Exit());
        tray = new NotifyIcon { Icon = icon, Text = Text, ContextMenuStrip = trayMenu };
        tray.DoubleClick += (_, _) => ShowConsole();
        Shown += async (_, _) => await InitializeAsync();
    }

    public static Task RunAsync(Uri address, string profile, EventWaitHandle showRequested, CancellationToken stopping, Action? onReady = null)
    {
        var completed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try
            {
                Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
                Application.EnableVisualStyles();
                using var stream = typeof(DesktopConsole).Assembly.GetManifestResourceStream("DeskSideDisplay.ico")!;
                using var icon = new Icon(stream);
                using var console = new DesktopConsole(address, profile, showRequested, stopping, icon, onReady);
                Application.Run(console);
                completed.SetResult();
            }
            catch (Exception error) { completed.SetException(error); }
        }) { Name = "DeskSideDisplay console" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return completed.Task;
    }

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        tray.Visible = true;
        activation = ThreadPool.RegisterWaitForSingleObject(showRequested, (_, _) => Post(ShowConsole), null, Timeout.Infinite, false);
        shutdown = stopping.Register(() => Post(Exit));
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (!exitRequested && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            activation?.Unregister(null);
            shutdown.Dispose();
            tray.Dispose();
            trayMenu.Dispose();
        }
        base.Dispose(disposing);
    }

    private async Task InitializeAsync()
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;

            var browser = view.CoreWebView2;
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsWebMessageEnabled = false;
            browser.NavigationStarting += (_, e) =>
            {
                e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out var destination) ||
                    destination.GetLeftPart(UriPartial.Path) != address.GetLeftPart(UriPartial.Path);
            };
            browser.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps)
                    OpenLink(url);
            };
            browser.NavigationCompleted += (_, e) =>
            {
                if (!e.IsSuccess)
                {
                    if (!loaded) loading.Text = "无法连接本机副屏服务。请从托盘退出后重新打开。";
                    return;
                }
                loading.Hide();
                view.Show();
                loaded = true;
                Interlocked.Exchange(ref onReady, null)?.Invoke();
                if (checkOnLoad) RequestUpdate();
            };
            view.Source = address;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (IsDisposed) return;
            loading.Text = "安装 Microsoft Edge WebView2 运行时后，重新打开桌面副屏。";
            if (MessageBox.Show(this, "需要 Microsoft Edge WebView2 运行时。是否打开微软官方下载页？",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                OpenLink(new Uri("https://developer.microsoft.com/microsoft-edge/webview2/#download"));
        }
        catch (Exception error) when (error is COMException or InvalidOperationException or IOException)
        {
            if (!IsDisposed) loading.Text = "控制台加载失败。请从托盘退出桌面副屏，然后重新打开。";
        }
    }

    private void Post(Action action)
    {
        try { BeginInvoke(action); }
        catch (InvalidOperationException) { }
    }

    private void ShowConsole()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    private void RequestUpdate()
    {
        ShowConsole();
        checkOnLoad = !loaded;
        if (loaded) _ = view.CoreWebView2.ExecuteScriptAsync("scrollTo(0, 0); document.getElementById('check-update')?.click()");
    }

    private void Exit()
    {
        exitRequested = true;
        Close();
    }

    private static void OpenLink(Uri url) => Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
}
