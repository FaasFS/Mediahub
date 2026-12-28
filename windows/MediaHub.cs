// Tray program for the Windows build. All server logic lives in launcher.ts; this only shows and controls it.
// Compiled by build.ps1 with the C# compiler that ships with Windows (language version 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("MediaHub")]
[assembly: System.Reflection.AssemblyProduct("Unified Media Hub")]
[assembly: System.Reflection.AssemblyCompany("FaasFS")]
[assembly: System.Reflection.AssemblyVersion("0.0.1.0")]

/// <summary>Windows ends every process in the job when this program ends, however it ends.</summary>
static class Job
{
    [StructLayout(LayoutKind.Sequential)]
    struct Basic { public long A, B; public uint Flags; public UIntPtr C, D; public uint E; public UIntPtr F; public uint G, H; }
    [StructLayout(LayoutKind.Sequential)]
    struct Extended { public Basic Info; public ulong I1, I2, I3, I4, I5, I6; public UIntPtr M1, M2, M3, M4; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, int size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    static readonly IntPtr handle = Create();

    static IntPtr Create()
    {
        IntPtr h = CreateJobObject(IntPtr.Zero, null);
        Extended e = new Extended();
        e.Info.Flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        SetInformationJobObject(h, 9, ref e, Marshal.SizeOf(typeof(Extended)));
        return h;
    }
    public static void Add(Process p) { AssignProcessToJobObject(handle, p.Handle); }
}

/// <summary>Reads and edits config.env while keeping its comments.</summary>
static class Config
{
    public static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    public static readonly string Data = Environment.GetEnvironmentVariable("MEDIAHUB_DATA")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MediaHub");
    public static readonly string FilePath = Path.Combine(Data, "config.env");
    static readonly UTF8Encoding utf8 = new UTF8Encoding(false);

    public static bool Exists { get { return File.Exists(FilePath); } }

    static string[] Lines() { return File.ReadAllLines(Exists ? FilePath : Path.Combine(Root, "config.example.env"), utf8); }

    public static string Get(string key, string fallback)
    {
        foreach (string l in Lines())
            if (l.StartsWith(key + "=")) { string v = l.Substring(key.Length + 1).Trim(); return v == "" ? fallback : v; }
        return fallback;
    }

    public static void Save(Dictionary<string, string> values)
    {
        List<string> lines = new List<string>(Lines());
        foreach (KeyValuePair<string, string> kv in values)
        {
            int i = lines.FindIndex(delegate(string l) { return l.StartsWith(kv.Key + "="); });
            string line = kv.Key + "=" + kv.Value;
            if (i >= 0) lines[i] = line; else lines.Add(line);
        }
        Directory.CreateDirectory(Data);
        File.WriteAllLines(FilePath, lines.ToArray(), utf8);
    }
}

public class SettingsForm : Form
{
    readonly TextBox tmdb = new TextBox(), tvdb = new TextBox();
    readonly NumericUpDown port = new NumericUpDown();
    readonly CheckBox lan = new CheckBox();
    readonly bool firstRun = !Config.Exists;

    public SettingsForm()
    {
        Text = "MediaHub settings";
        Font = new Font("Segoe UI", 9.75f);
        AutoScaleMode = AutoScaleMode.Dpi;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(18);
        try { Icon = Icon.ExtractAssociatedIcon(typeof(SettingsForm).Assembly.Location); } catch { }

        FlowLayoutPanel p = new FlowLayoutPanel();
        p.FlowDirection = FlowDirection.TopDown;
        p.AutoSize = true;
        p.WrapContents = false;
        p.Dock = DockStyle.Fill;
        Controls.Add(p);

        // Keys are asked for once. Later changes belong in the web page, whose saved keys win over config.env.
        if (firstRun)
        {
            AddText(p, "TMDB API key (needed for search)");
            AddBox(p, tmdb, Config.Get("TMDB_API_KEY", ""));
            AddLink(p, "Get a free TMDB key", "https://www.themoviedb.org/settings/api");
            AddText(p, "TVDB API key (optional, improves anime detection)");
            AddBox(p, tvdb, Config.Get("TVDB_API_KEY", ""));
            AddLink(p, "Get a TVDB key", "https://thetvdb.com/api-information");
        }
        else AddText(p, "Change API keys in MediaHub itself, under Administration, API keys.");
        AddText(p, "Port");
        port.Minimum = 1; port.Maximum = 65535; port.Width = 100;
        decimal n; port.Value = decimal.TryParse(Config.Get("PORT", "3000"), out n) && n >= 1 && n <= 65535 ? n : 3000;
        p.Controls.Add(port);
        lan.Text = "Let other devices on my network open MediaHub";
        lan.AutoSize = true;
        lan.Margin = new Padding(3, 14, 3, 14);
        lan.Checked = Config.Get("HOST", "0.0.0.0") != "127.0.0.1";
        p.Controls.Add(lan);

        FlowLayoutPanel buttons = new FlowLayoutPanel();
        buttons.AutoSize = true;
        Button ok = new Button(); ok.Text = "Save and start"; ok.AutoSize = true; ok.Padding = new Padding(8, 2, 8, 2); ok.Click += delegate { Save(); };
        Button cancel = new Button(); cancel.Text = "Cancel"; cancel.AutoSize = true; cancel.Padding = new Padding(8, 2, 8, 2); cancel.DialogResult = DialogResult.Cancel;
        buttons.Controls.Add(ok); buttons.Controls.Add(cancel);
        p.Controls.Add(buttons);
        AcceptButton = ok; CancelButton = cancel;
    }

    static void AddText(Control p, string text) { Label l = new Label(); l.Text = text; l.AutoSize = true; l.Margin = new Padding(3, 10, 3, 3); p.Controls.Add(l); }
    static void AddBox(Control p, TextBox b, string value) { b.Width = 420; b.Text = value; p.Controls.Add(b); }
    static void AddLink(Control p, string text, string url) { LinkLabel l = new LinkLabel(); l.Text = text; l.AutoSize = true; l.LinkClicked += delegate { Process.Start(url); }; p.Controls.Add(l); }

    void Save()
    {
        if (firstRun && tmdb.Text.Trim() == "" && MessageBox.Show(this, "Search does not work without a TMDB key. You can add it later under Administration, API keys. Continue?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        Dictionary<string, string> v = new Dictionary<string, string>();
        if (firstRun) { v["TMDB_API_KEY"] = tmdb.Text.Trim(); v["TVDB_API_KEY"] = tvdb.Text.Trim(); }
        v["PORT"] = ((int)port.Value).ToString();
        v["HOST"] = lan.Checked ? "0.0.0.0" : "127.0.0.1";
        try { Config.Save(v); }
        catch (Exception e) { MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error); return; }
        DialogResult = DialogResult.OK;
        Close();
    }
}

class Tray : ApplicationContext
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    readonly NotifyIcon icon = new NotifyIcon();
    readonly Control ui = new Control();
    readonly ToolStripMenuItem open, status, autostart, backup;
    Process server;
    string url, error;
    bool stopping, openWhenReady;

    public Tray(bool browser)
    {
        ui.CreateControl();
        IntPtr force = ui.Handle; // needed for BeginInvoke from other threads
        openWhenReady = browser;

        ContextMenuStrip menu = new ContextMenuStrip();
        status = new ToolStripMenuItem("Starting"); status.Enabled = false;
        open = Item("Open MediaHub", delegate { if (url != null) Process.Start(url); });
        open.Font = new Font(open.Font, FontStyle.Bold); open.Enabled = false;
        backup = Item("Back up now", delegate { Send("backup"); }); backup.Enabled = false;
        autostart = Item("Start when I sign in", delegate { ToggleAutostart(); });
        menu.Items.AddRange(new ToolStripItem[] {
            status, open, new ToolStripSeparator(),
            Item("Settings", delegate { Settings(); }), backup,
            Item("Open data folder", delegate { Directory.CreateDirectory(Config.Data); Process.Start("explorer.exe", "\"" + Config.Data + "\""); }),
            autostart, new ToolStripSeparator(),
            Item("Restart", delegate { Stop(); Start(); }), Item("Exit", delegate { Stop(); icon.Visible = false; ExitThread(); }),
        });
        menu.Opening += delegate { autostart.Checked = IsAutostart(); };
        icon.ContextMenuStrip = menu;
        try { icon.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { icon.Icon = SystemIcons.Application; }
        icon.DoubleClick += delegate { if (url != null) Process.Start(url); };
        icon.Visible = true;
        SystemEvents.SessionEnding += delegate { Stop(); };
        Start();
    }

    static ToolStripMenuItem Item(string text, EventHandler click) { return new ToolStripMenuItem(text, null, click); }

    void SetStatus(string text)
    {
        status.Text = text;
        icon.Text = ("MediaHub: " + text).Substring(0, Math.Min(63, 10 + text.Length));
    }

    void Start()
    {
        stopping = false; url = null; error = null;
        SetStatus("Starting");
        ProcessStartInfo s = new ProcessStartInfo(Path.Combine(Config.Root, @"runtime\node.exe"), "\"" + Path.Combine(Config.Root, @"app\launcher.mjs") + "\"");
        s.UseShellExecute = false; s.CreateNoWindow = true;
        s.RedirectStandardInput = s.RedirectStandardOutput = true;
        s.StandardOutputEncoding = Encoding.UTF8;
        s.EnvironmentVariables["MEDIAHUB_TRAY"] = "1";
        Process p = new Process();
        p.StartInfo = s;
        p.EnableRaisingEvents = true;
        p.OutputDataReceived += delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) ui.BeginInvoke(new Action(delegate { if (p == server) OnLine(e.Data); })); };
        p.Exited += delegate { ui.BeginInvoke(new Action(delegate { if (p == server) OnExit(); })); };
        try { p.Start(); }
        catch (Exception e) { SetStatus("Not running"); Show("MediaHub could not start: " + e.Message + "\n\nExtract the whole zip file before starting MediaHub.exe."); return; }
        server = p;
        Job.Add(p);
        p.BeginOutputReadLine();
    }

    void OnLine(string line)
    {
        int i = line.IndexOf(' ');
        if (!line.StartsWith("@") || i < 0) return;
        string kind = line.Substring(1, i - 1), text = line.Substring(i + 1);
        if (kind == "status") SetStatus(text);
        else if (kind == "error") error = text;
        else if (kind == "notice") icon.ShowBalloonTip(8000, "MediaHub", text, ToolTipIcon.Info);
        else if (kind == "ready")
        {
            url = text;
            open.Enabled = backup.Enabled = true;
            SetStatus("Running at " + url);
            if (openWhenReady) Process.Start(url);
            else icon.ShowBalloonTip(5000, "MediaHub", "Running at " + url, ToolTipIcon.Info);
            openWhenReady = false;
        }
    }

    void OnExit()
    {
        open.Enabled = backup.Enabled = false;
        url = null;
        SetStatus("Not running");
        if (!stopping) Show((error ?? "MediaHub stopped unexpectedly.") + "\n\nLogs are in " + Path.Combine(Config.Data, "logs"));
    }

    static void Show(string text) { MessageBox.Show(text, "MediaHub", MessageBoxButtons.OK, MessageBoxIcon.Warning); }

    void Send(string command)
    {
        try { if (server != null && !server.HasExited) { server.StandardInput.WriteLine(command); server.StandardInput.Flush(); } } catch (IOException) { }
    }

    void Stop()
    {
        stopping = true;
        if (server == null) return;
        // Closing stdin also stops a server that is still starting up.
        Send("stop");
        try { server.StandardInput.Close(); } catch (Exception) { }
        if (!server.WaitForExit(45000)) try { server.Kill(); } catch (Exception) { }
        server = null;
        OnExit();
    }

    void Settings()
    {
        using (SettingsForm f = new SettingsForm())
            if (f.ShowDialog() == DialogResult.OK) { Stop(); openWhenReady = true; Start(); }
    }

    static string AutostartCommand { get { return "\"" + Application.ExecutablePath + "\" --background"; } }
    static bool IsAutostart() { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && (k.GetValue("MediaHub") as string) == AutostartCommand; }
    static void ToggleAutostart()
    {
        bool on = IsAutostart();
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey)) { if (on) k.DeleteValue("MediaHub", false); else k.SetValue("MediaHub", AutostartCommand); }
    }
}

static class Program
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args)
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using (Mutex m = new Mutex(true, @"Local\UnifiedMediaHub", out first))
        {
            if (!first) { Process.Start("http://localhost:" + Config.Get("PORT", "3000")); return; }
            if (!Config.Exists) using (SettingsForm f = new SettingsForm()) if (f.ShowDialog() != DialogResult.OK) return;
            Application.Run(new Tray(Array.IndexOf(args, "--background") < 0));
        }
    }
}
