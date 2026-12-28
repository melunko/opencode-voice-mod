using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Microphone access for the voice mod. It keeps nothing and writes no files.
//   VoiceHelper devices   one device name per line
//   VoiceHelper capture   waits for "start<TAB>key<TAB>device name", then writes 16 kHz mono PCM to stdout
//                         until "stop" or a closed stdin. Events go to stderr: ready, released, error<TAB>text.
static class Program
{
    const int Rate = 16000, BufferBytes = Rate * 2 / 20, Buffers = 6; // 50 ms each

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 1)]
    struct Caps { public ushort Mid, Pid; public uint Version; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; public uint Formats; public ushort Channels, Reserved; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    struct Format { public ushort Tag, Channels; public uint Rate, BytesPerSecond; public ushort Align, Bits, Extra; }
    [StructLayout(LayoutKind.Sequential)]
    struct Header { public IntPtr Data; public uint Length, Recorded; public IntPtr User; public uint Flags, Loops; public IntPtr Next, Reserved; }

    [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int waveInGetDevCapsW(IntPtr id, out Caps caps, int size);
    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr handle, int id, ref Format format, IntPtr callback, IntPtr instance, int flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr handle, IntPtr header, int size);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr handle, IntPtr header, int size);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr handle);
    [DllImport("winmm.dll")] static extern int waveInReset(IntPtr handle);
    [DllImport("winmm.dll")] static extern int waveInClose(IntPtr handle);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [UnmanagedFunctionPointer(CallingConvention.StdCall, CharSet = CharSet.Unicode)]
    delegate bool DeviceFound(IntPtr id, string description, string module, IntPtr context);
    [DllImport("dsound.dll")] static extern int DirectSoundCaptureEnumerateW(DeviceFound callback, IntPtr context);

    static readonly TextWriter Events = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false)) { AutoFlush = true };
    static void Event(string line) { lock (Events) Events.WriteLine(line); }

    // winmm cuts names at 31 characters; DirectSound knows the full ones.
    static List<string> Devices()
    {
        var full = new List<string>();
        try { DirectSoundCaptureEnumerateW((id, description, module, context) => { full.Add(description); return true; }, IntPtr.Zero); } catch (DllNotFoundException) { }
        var names = new List<string>();
        for (int i = 0; i < waveInGetNumDevs(); i++)
        {
            waveInGetDevCapsW((IntPtr)i, out var caps, Marshal.SizeOf(typeof(Caps)));
            names.Add(full.Find(name => caps.Name.Length > 0 && name.StartsWith(caps.Name, StringComparison.Ordinal)) ?? caps.Name);
        }
        return names;
    }

    static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "devices")
        {
            using (var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false))) foreach (var name in Devices()) output.WriteLine(name);
            return 0;
        }
        if (args.Length != 1 || args[0] != "capture") return 2;
        try { return Capture(); }
        catch (Exception error) { Event("error\t" + error.Message); return 1; }
    }

    static int Capture()
    {
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        var command = (input.ReadLine() ?? "").Split('\t');
        if (command.Length != 3 || command[0] != "start") return 0;
        int key = int.Parse(command[1]);
        int device = -1; // WAVE_MAPPER: the Windows default
        if (command[2] != "" && (device = Devices().IndexOf(command[2])) < 0) throw new InvalidOperationException("microphone-missing");

        var stop = false;
        var signal = new AutoResetEvent(false);
        var format = new Format { Tag = 1, Channels = 1, Rate = Rate, BytesPerSecond = Rate * 2, Align = 2, Bits = 16 };
        int result = waveInOpen(out var handle, device, ref format, signal.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000);
        if (result != 0) throw new InvalidOperationException("microphone-busy (" + result + ")");
        int size = Marshal.SizeOf(typeof(Header));
        var headers = new IntPtr[Buffers];
        for (int i = 0; i < Buffers; i++)
        {
            headers[i] = Marshal.AllocHGlobal(size);
            Marshal.StructureToPtr(new Header { Data = Marshal.AllocHGlobal(BufferBytes), Length = BufferBytes }, headers[i], false);
            waveInPrepareHeader(handle, headers[i], size); waveInAddBuffer(handle, headers[i], size);
        }
        result = waveInStart(handle);
        if (result != 0) throw new InvalidOperationException("microphone-busy (" + result + ")");
        Event("ready");
        new Thread(() => { try { input.ReadLine(); } catch (IOException) { } Volatile.Write(ref stop, true); signal.Set(); }) { IsBackground = true }.Start();

        var stdout = Console.OpenStandardOutput();
        var bytes = new byte[BufferBytes];
        bool released = key == 0;
        int next = 0;
        while (true)
        {
            signal.WaitOne(20);
            bool ending = Volatile.Read(ref stop);
            if (ending) waveInReset(handle); // hands back the partly filled buffer, so the last word is not lost
            for (int i = 0; i < Buffers; i++)
            {
                var header = (Header)Marshal.PtrToStructure(headers[next], typeof(Header));
                if ((header.Flags & 1) == 0) break;
                Marshal.Copy(header.Data, bytes, 0, (int)header.Recorded);
                stdout.Write(bytes, 0, (int)header.Recorded);
                if (!ending) { header.Flags &= ~1u; header.Recorded = 0; Marshal.StructureToPtr(header, headers[next], false); waveInAddBuffer(handle, headers[next], size); }
                next = (next + 1) % Buffers;
            }
            stdout.Flush();
            if (ending) break;
            if (!released && (GetAsyncKeyState(key) & 0x8000) == 0) { released = true; Event("released"); }
        }
        waveInClose(handle);
        return 0;
    }
}
