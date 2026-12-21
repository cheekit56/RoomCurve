// RoomCurve - uscita digitale codificata (sperimentale, solo Windows, Esperto):
// il 5.1 già corretto dal DSP viene codificato in AC3 oppure E-AC-3 (5.1, senza Atmos) e mandato come flusso IEC 61937
// sull'uscita ottica o HDMI, per gli amplificatori che accettano solo audio compresso e non il PCM multicanale.
// La codifica la fa FFmpeg (ffmpeg.exe ridotto, LGPL, accanto al motore: vedi build/ffmpeg-ac3.sh e THIRD-PARTY.txt).
// Il percorso normale (PCM su WASAPI o ASIO) non passa di qui.
//
// Orologio: comanda sempre l'uscita, come nel percorso normale. A ogni richiesta della scheda si calcolano i campioni PCM
// corrispondenti (AC3: 1 trama del collegamento a 48 kHz = 1 campione; E-AC-3: collegamento a 192 kHz = 4 trame per campione),
// si fanno passare dal DSP con Render (che tiene allineata la scheda virtuale con il suo ricampionatore) e si danno al codificatore;
// alla scheda vanno i byte IEC 61937 già pronti, dopo una piccola riserva (poco più di un pacchetto da 32 ms).
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using NAudio.Wave;

namespace RoomCurve;

// WAVEFORMATEXTENSIBLE_IEC61937 (Windows): serve per l'E-AC-3 sull'HDMI (collegamento a 192 kHz, 6 canali codificati a 48 kHz)
[StructLayout(LayoutKind.Sequential, Pack = 2)]
public sealed class WaveFormatIec61937 : WaveFormatExtensible
{
    int dwEncodedSamplesPerSec;
    int dwEncodedChannelCount;
    int dwAverageBytesPerSec;
    public WaveFormatIec61937(int linkRate, int encodedRate, int encodedChannels, Guid subFormat, int channelMask) : base(linkRate, 16, 2)
    {
        extraSize = 34;   // 22 di WAVEFORMATEXTENSIBLE + 3 DWORD
        Bitstream.SetExt(this, subFormat, channelMask);
        dwEncodedSamplesPerSec = encodedRate; dwEncodedChannelCount = encodedChannels; dwAverageBytesPerSec = 0;
    }
}

public sealed class Bitstream : IDisposable
{
    public static readonly Guid Iec61937Ac3 = new("00000092-0000-0010-8000-00aa00389b71");    // KSDATAFORMAT_SUBTYPE_IEC61937_DOLBY_DIGITAL
    public static readonly Guid Iec61937Eac3 = new("0000000a-0cea-0010-8000-00aa00389b71");   // KSDATAFORMAT_SUBTYPE_IEC61937_DOLBY_DIGITAL_PLUS
    static readonly System.Reflection.BindingFlags NP = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    internal static void SetExt(WaveFormatExtensible f, Guid sub, int mask)
    {
        var t = typeof(WaveFormatExtensible);
        t.GetField("dwChannelMask", NP)?.SetValue(f, mask);
        t.GetField("wValidBitsPerSample", NP)?.SetValue(f, (short)16);
        t.GetField("subFormat", NP)?.SetValue(f, sub);
    }
    // AC3: 2 canali, 16 bit, 48 kHz (come VLC); E-AC-3: 2 canali, 16 bit, 192 kHz con la struttura IEC 61937
    public static WaveFormat FormatFor(string codec)
    {
        if (codec == "eac3") return new WaveFormatIec61937(192000, 48000, 6, Iec61937Eac3, 0x3F);
        var f = new WaveFormatExtensible(48000, 16, 2); SetExt(f, Iec61937Ac3, 0x3); return f;
    }
    // ripiego solo per l'AC3: PCM a 2 canali 16 bit con dentro il flusso (molti amplificatori collegati in ottico lo riconoscono)
    public static WaveFormat PcmCarrier() { var f = new WaveFormatExtensible(48000, 16, 2); SetExt(f, new Guid("00000001-0000-0010-8000-00aa00389b71"), 0x3); return f; }

    public static string FindFfmpeg()
    {
        foreach (var d in new[] { AppContext.BaseDirectory, Path.GetDirectoryName(Environment.ProcessPath ?? "") ?? "" })
        {
            try { var p = Path.Combine(d, "ffmpeg.exe"); if (File.Exists(p)) return p; } catch { }
        }
        return null;
    }
    public static string[] Args(string codec) => new[] {
        "-hide_banner", "-loglevel", "error", "-fflags", "nobuffer", "-flags", "low_delay", "-probesize", "32", "-analyzeduration", "0",
        "-f", "f32le", "-ar", "48000", "-ch_layout", "5.1(side)", "-i", "pipe:0",
        "-c:a", codec == "eac3" ? "eac3" : "ac3", "-b:a", codec == "eac3" ? "1024k" : "640k",
        "-flush_packets", "1", "-f", "spdif", "pipe:1" };

    public readonly string Codec;
    public readonly int Mult;       // byte IEC 61937 per campione PCM a 48 kHz: AC3 4 (2 canali × 16 bit a 48 kHz), E-AC-3 16 (a 192 kHz)
    public readonly int Burst;      // un pacchetto: 1536 campioni PCM (32 ms)
    readonly int prime;             // riserva prima di mandare il flusso: un pacchetto + 8 ms
    readonly Process p;
    readonly BlockingCollection<byte[]> q = new(256);
    readonly object lk = new();
    readonly byte[] ring = new byte[1 << 21]; int rHead, rLen;
    bool primed; volatile bool closing;
    public long Under, Drop;
    public volatile string LastErr = "";
    public Action<string> OnDead;
    // codifica: una trama più i 256 campioni di anticipo del codificatore; riserva; il resto lo aggiunge l'amplificatore (decodifica)
    public double LatencyMs => 45 + prime / (double)(Mult * 48);   // 45 ms: codifica in tempo reale misurata dall'autotest su Windows (FFmpeg 6.1.2: media 45, da 22 a 72)

    public Bitstream(string ffmpeg, string codec)
    {
        Codec = codec == "eac3" ? "eac3" : "ac3";
        Mult = Codec == "eac3" ? 16 : 4;
        Burst = 1536 * Mult;
        prime = Burst + 384 * Mult;
        var si = new ProcessStartInfo(ffmpeg) { UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true };
        foreach (var a in Args(Codec)) si.ArgumentList.Add(a);
        p = Process.Start(si) ?? throw new Exception("codificatore non avviato");
        try { p.PriorityClass = ProcessPriorityClass.High; } catch { }
        new Thread(Writer) { IsBackground = true, Name = "bitstream-in" }.Start();
        new Thread(Reader) { IsBackground = true, Name = "bitstream-out" }.Start();
        new Thread(() => { try { string l; while ((l = p.StandardError.ReadLine()) != null) if (l.Trim().Length > 0) LastErr = l.Trim(); } catch { } }) { IsBackground = true }.Start();
    }
    void Writer()
    {
        try { var s = p.StandardInput.BaseStream; foreach (var b in q.GetConsumingEnumerable()) { s.Write(b, 0, b.Length); s.Flush(); } }
        catch (Exception ex) { if (!closing) { LastErr = ex.Message; } }
    }
    void Reader()
    {
        try
        {
            var s = p.StandardOutput.BaseStream; var b = new byte[16384]; int n;
            while ((n = s.Read(b, 0, b.Length)) > 0)
            {
                lock (lk)
                {
                    if (rLen + n > ring.Length) { int dropN = rLen + n - ring.Length; rHead = (rHead + dropN) % ring.Length; rLen -= dropN; Drop++; }
                    int w = (rHead + rLen) % ring.Length, first = Math.Min(n, ring.Length - w);
                    Buffer.BlockCopy(b, 0, ring, w, first);
                    if (n > first) Buffer.BlockCopy(b, first, ring, 0, n - first);
                    rLen += n;
                }
            }
        }
        catch (Exception ex) { if (!closing) LastErr = ex.Message; }
        if (!closing) { try { OnDead?.Invoke(LastErr); } catch { } }
    }
    // campioni PCM 6 canali (L R C LFE Ls Rs, float) verso il codificatore; non blocca mai il thread della scheda
    public void Push(float[] pcm, int values)
    {
        if (closing || values <= 0) return;
        var b = new byte[values * 4]; Buffer.BlockCopy(pcm, 0, b, 0, values * 4);
        if (!q.TryAdd(b)) Drop++;
    }
    // byte IEC 61937 per la scheda; finché la riserva non è pronta (o dopo un buco) manda silenzio
    public int Pull(byte[] dst, int off, int count)
    {
        lock (lk)
        {
            if (!primed && rLen >= prime) primed = true;
            int n = primed ? Math.Min(count, rLen) : 0; n -= n % 4;
            int first = Math.Min(n, ring.Length - rHead);
            if (n > 0) { Buffer.BlockCopy(ring, rHead, dst, off, first); if (n > first) Buffer.BlockCopy(ring, 0, dst, off + first, n - first); rHead = (rHead + n) % ring.Length; rLen -= n; }
            if (n < count) { Array.Clear(dst, off + n, count - n); if (primed) { Under++; primed = false; } }
            return count;
        }
    }
    public int Buffered { get { lock (lk) return rLen; } }
    // solo per l'autotest: prende i byte pronti senza riserva né silenzio
    internal int Take(byte[] dst)
    {
        lock (lk)
        {
            int n = Math.Min(dst.Length, rLen); n -= n % 4; int first = Math.Min(n, ring.Length - rHead);
            if (n > 0) { Buffer.BlockCopy(ring, rHead, dst, 0, first); if (n > first) Buffer.BlockCopy(ring, 0, dst, first, n - first); rHead = (rHead + n) % ring.Length; rLen -= n; }
            return n;
        }
    }
    public void Dispose()
    {
        closing = true;
        try { q.CompleteAdding(); } catch { }
        try { p.StandardInput.Close(); } catch { }
        try { if (!p.WaitForExit(800)) p.Kill(true); } catch { }
        try { p.Dispose(); } catch { }
    }

    // autoverifica senza scheda audio (RoomCurveEngine.exe --test-bitstream [ffmpeg.exe]): il codificatore parte,
    // i pacchetti IEC 61937 hanno l'intestazione giusta (Pa F872, Pb 4E1F), il tipo giusto (AC3 1, E-AC-3 21)
    // e il passo giusto (6144 o 24576 byte), e il ritardo della codifica in tempo reale resta basso
    public static bool SelfTest(string ffmpeg, Action<string> say)
    {
        bool ok = true; void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; }
        if (string.IsNullOrEmpty(ffmpeg) || !File.Exists(ffmpeg)) { Check(false, "ffmpeg.exe non trovato: " + ffmpeg); return false; }
        foreach (var codec in new[] { "ac3", "eac3" })
        {
            using var b = new Bitstream(ffmpeg, codec);
            const int blk = 480, secs = 3;
            var pcm = new float[blk * 6]; long t = 0; var sw = Stopwatch.StartNew(); double lagSum = 0, lagMin = 1e9, lagMax = 0; int lagN = 0;
            var got = new List<byte>(); var tmp = new byte[65536];
            for (int i = 0; i < secs * 100; i++)
            {
                for (int s = 0; s < blk; s++, t++) for (int k = 0; k < 6; k++) pcm[s * 6 + k] = (float)(0.25 * Math.Sin(2 * Math.PI * (300 + 200 * k) * t / 48000.0));
                b.Push(pcm, pcm.Length);
                while (sw.Elapsed.TotalMilliseconds < (i + 1) * 10.0) Thread.Sleep(1);
                int have = b.Buffered; if (i > 100) { double lg = (t * b.Mult - (got.Count + have)) / (double)(b.Mult * 48); lagSum += lg; lagN++; lagMin = Math.Min(lagMin, lg); lagMax = Math.Max(lagMax, lg); }
                int n = b.Take(tmp); for (int j = 0; j < n; j++) got.Add(tmp[j]);
            }
            Thread.Sleep(300); var tail = new byte[Math.Max(4, b.Buffered)]; int nt = b.Take(tail); for (int j = 0; j < nt; j++) got.Add(tail[j]);
            var a = got.ToArray(); var pos = new List<int>();
            for (int i = 0; i + 8 <= a.Length; i += 2) if (a[i] == 0x72 && a[i + 1] == 0xF8 && a[i + 2] == 0x1F && a[i + 3] == 0x4E) pos.Add(i);
            int type = pos.Count > 0 ? (a[pos[0] + 4] & 0x1F) : -1, want = codec == "eac3" ? 21 : 1, step = codec == "eac3" ? 24576 : 6144;
            bool steady = true; for (int i = 1; i < pos.Count; i++) if (pos[i] - pos[i - 1] != step) steady = false;
            int expect = secs * 48000 / 1536;
            say($"{codec}: {a.Length} byte, {pos.Count} pacchetti (attesi circa {expect}), tipo {type}, ritardo della codifica medio {(lagN > 0 ? lagSum / lagN : 0):0} ms (min {lagMin:0}, max {lagMax:0}), errore: {b.LastErr}");
            Check(pos.Count >= expect - 4, codec + ": il codificatore produce i pacchetti in tempo reale");
            Check(type == want, codec + ": tipo di dati IEC 61937 giusto (" + want + ")");
            Check(steady, codec + ": un pacchetto ogni " + step + " byte (32 ms)");
            Check(lagN > 0 && lagSum / lagN < 120, codec + ": ritardo della codifica sotto 120 ms");
        }
        var f1 = FormatFor("ac3"); var f2 = FormatFor("eac3");
        Check(f1.SampleRate == 48000 && f1.Channels == 2 && f1.BitsPerSample == 16 && f1.BlockAlign == 4 && f1.ExtraSize == 22, "formato AC3: 2 canali, 16 bit, 48 kHz");
        Check(f2.SampleRate == 192000 && f2.Channels == 2 && f2.BitsPerSample == 16 && f2.BlockAlign == 4 && f2.ExtraSize == 34 && Marshal.SizeOf(typeof(WaveFormatIec61937)) == 52, "formato E-AC-3: 2 canali, 16 bit, 192 kHz, struttura IEC 61937 da 52 byte");
        return ok;
    }
}

// fornisce alla scheda i byte IEC 61937, facendo lavorare il DSP al ritmo della scheda
public sealed class BitstreamProvider : IWaveProvider
{
    readonly Engine e; readonly Bitstream bs; float[] tmp = new float[0]; long acc;
    public WaveFormat WaveFormat { get; }
    public BitstreamProvider(Engine e, Bitstream bs, WaveFormat f) { this.e = e; this.bs = bs; WaveFormat = f; }
    public int Read(byte[] buffer, int offset, int count)
    {
        count -= count % 4;
        acc += count;
        int pcm = (int)(acc / bs.Mult); acc -= (long)pcm * bs.Mult;
        if (pcm > 0) { int n = pcm * 6; if (tmp.Length < n) tmp = new float[n]; e.Render(tmp, pcm, 6); bs.Push(tmp, n); }
        return bs.Pull(buffer, offset, count);
    }
}
