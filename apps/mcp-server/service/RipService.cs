// Optional Windows SCM host. No SAP code or assemblies are included.
using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;

public sealed class RipService : ServiceBase
{
    private Process child;
    private readonly object logLock = new object();
    private readonly string[] arguments;

    public RipService(string[] args) { arguments = args; ServiceName = "ReportIntelligence"; CanStop = true; }
    private static string Quote(string value) { return "\"" + value + "\""; }
    protected override void OnStart(string[] args)
    {
        if (arguments.Length != 3) throw new InvalidOperationException("Expected node path, server entry, and configuration path");
        var info = new ProcessStartInfo(arguments[0], Quote(arguments[1]) + " serve") {
            UseShellExecute = false, CreateNoWindow = true,
            WorkingDirectory = Path.GetDirectoryName(arguments[2]),
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        info.EnvironmentVariables["RIP_CONFIG_PATH"] = arguments[2];
        child = new Process { StartInfo = info, EnableRaisingEvents = true };
        child.OutputDataReceived += Log;
        child.ErrorDataReceived += Log;
        child.Exited += delegate { if (child != null && child.ExitCode != 0) { ExitCode = child.ExitCode; Stop(); } };
        child.Start();
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
        if (child.WaitForExit(1500)) throw new InvalidOperationException("Remote MCP exited during startup; inspect service.log");
    }
    private void Log(object sender, DataReceivedEventArgs e)
    {
        if (e.Data == null) return;
        try { lock (logLock) {
            var directory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "logs");
            Directory.CreateDirectory(directory);
            var file = Path.Combine(directory, "service.log");
            if (File.Exists(file) && new FileInfo(file).Length > 5 * 1024 * 1024) File.WriteAllText(file, "");
            File.AppendAllText(file, DateTime.UtcNow.ToString("O") + " " + e.Data + Environment.NewLine);
        } } catch { /* A logging failure must not crash the service. */ }
    }
    protected override void OnStop()
    {
        if (child == null) return;
        if (!child.HasExited) {
            child.StandardInput.Close(); // Node drains HTTPS requests and shuts down the worker.
            if (!child.WaitForExit(10000)) {
                using (var killer = Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + child.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })) killer.WaitForExit(5000);
            }
        }
        child.Dispose(); child = null;
    }
    public static void Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--console") {
            var remaining = new string[args.Length - 1]; Array.Copy(args, 1, remaining, 0, remaining.Length);
            var instance = new RipService(remaining); instance.OnStart(new string[0]);
            Console.ReadLine(); instance.OnStop(); return;
        }
        ServiceBase.Run(new RipService(args));
    }
}
