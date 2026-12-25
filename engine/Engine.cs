// RoomCurve - cattura (loopback WASAPI della scheda virtuale) -> DSP -> uscita sulla scheda vera:
//   WASAPI esclusivo (predefinito: niente mixer di Windows, il suono arriva alla scheda così com'è), ASIO, oppure WASAPI condiviso.
// L'orologio di uscita comanda; un piccolo ricampionatore adattivo compensa la differenza tra i due orologi.
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace RoomCurve;

// Regolatore dei due orologi (scheda virtuale e scheda vera): cambia di pochissimo la velocità di lettura per tenere la riserva a metà.
// Per l'ascolto va bene: sinistra e destra cambiano insieme. Durante una MISURA no: le casse suonano una dopo l'altra, e una velocità che
// cambia sposta gli arrivi (600-700 ppm nei primi 20 secondi = circa 3 ms falsi tra sinistra e destra, visti nelle misure di Mauro Ottonello)
// e spalma la risposta all'impulso, quindi la fase. Mentre si misura la velocità resta fissa: rimane solo la differenza vera tra i due
// orologi, piccola e costante, che la calibrazione misura e toglie (riferimento di tempo).
public sealed class ClockReg
{
    // Ascolto: velocità = Kp * errore + parte lenta. I valori sono in secondi, quindi non dipendono dalla grandezza dei blocchi, e danno uno
    // smorzamento 1 con una riserva di 60 ms (errore = scarto / riserva: 1/0,06 = 16,7 al secondo; 16,7*Kp = 2*w e 16,7*Ki = w*w, con w = 1/60 s).
    // Prima lo smorzamento era circa 0,2 (0,07 nei primi 4 s): dopo ogni avvio la velocità ondeggiava di oltre 1000 ppm per un paio di minuti.
    const double Kp = 2e-3, Ki = 1.67e-5, Smooth = 3, Learn = 1;
    double integ, errF, time, sum, start; long blocks; bool hold;
    public double Adj { get; private set; }
    public double Drift => integ;   // solo la parte lenta = differenza vera tra i due orologi
    // quando la musica riparte la differenza tra gli orologi (integ) resta: le schede sono le stesse. Si azzera solo aprendo le schede (all)
    public void Reset(bool all) { errF = 0; time = 0; sum = 0; start = 0; blocks = 0; if (all) { integ = 0; Adj = 0; hold = false; } }
    // true se si entra o si esce dalla misura
    public bool SetHold(bool h) { if (h == hold) return false; hold = h; Reset(false); return true; }
    // ahead = campioni che la scheda virtuale ha già suonato ma non ha ancora consegnato: la cattura arriva a pacchetti da 10 ms e senza questo
    // conto la riserva sembra salire e scendere di un pacchetto intero
    public double Next(int avail, int target, double outRate, int block, double ahead = 0)
    {
        // riserva quasi finita o tripla (orologi lontanissimi o computer bloccato): il regolatore riprende. La calibrazione se ne accorge
        // dal riferimento di tempo e chiede di rimisurare
        if (hold && avail > target * 0.25 && avail < target * 3) return Adj = 0;
        double dt = block / outRate, level = avail + ahead; time += dt;
        if (hold) start = target;
        else if (time <= Learn || blocks == 0)
        {
            // primo secondo: velocità ferma alla differenza già nota, si impara solo a che livello sta la riserva. Tenere quello, invece di
            // correre verso il valore esatto, evita la spinta iniziale; i limiti proteggono da un avvio con troppi o pochi dati
            sum += level; blocks++; start = Math.Clamp(sum / blocks, target * 0.75, target * 1.75);
            return Adj = integ;
        }
        errF += dt / Smooth * ((level - start) / target - errF);
        integ = Math.Clamp(integ + Ki * dt * errF, -0.002, 0.002);
        return Adj = Math.Clamp(errF * Kp + integ, -0.003, 0.003);
    }
    // autoverifica (RoomCurveEngine.exe --test-upmix): quanto si sposta il tempo tra uno sweep e quello dopo 4,6 s, all'inizio di una misura
    public static bool SelfTest(Action<string> say)
    {
        bool ok = true; void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; }
        (double ms, double spread, int holes, double tail) Run(bool hold, double ppm, double secs)
        {
            var g = new ClockReg(); g.SetHold(hold); const int B = 512, T = 2880, H = SincResampler.H; double fsI = 48000 * (1 + ppm * 1e-6), rp = H - 1, slip = 0, s1 = 0, s2 = 0, lo = 9, hi = -9; bool primed = false; int holes = 0; double adj = 0;
            for (long n = 0; n * B < secs * 48000; n++)
            {
                double t = n * B / 48000.0; int got = (int)(t * fsI / 480) * 480, avail = got - (int)rp;   // pacchetti da 10 ms
                if (!primed) { if (avail < T) continue; primed = true; }
                adj = g.Next(avail, T, 48000, B); if (avail < B + H) holes++;
                rp += (1 + adj) * B; slip += adj * B / 48.0;
                if (t < 1.5) s1 = slip; if (t < 6.1) s2 = slip; if (t > 1.5 && t < 40) { lo = Math.Min(lo, adj); hi = Math.Max(hi, adj); }
            }
            return (s2 - s1, (hi - lo) * 1e6, holes, adj * 1e6);
        }
        // ascolto: la velocità non deve ondeggiare, altrimenti un segnale di prova con più toni si allarga e sembra distorto. Pacchetti da 10 ms
        // con arrivi irregolari, blocchi veri del motore (256), scheda che chiede 441, 480 o 1024 campioni per volta, orologi diversi fino a
        // 1500 ppm; a metà la sorgente si ferma e riparte. Si guarda quanto cambia la velocità in 2,7 s (131072 campioni), senza salti.
        (double wob, int holes, double again, double tail) Listen(double ppm, int cb, int seed)
        {
            const int B = Engine.Block, T = 2880, H = SincResampler.H; const double S = 360, Off = 240; var g = new ClockReg(); var rnd = new Random(seed); double fsI = 48000 * (1 + ppm * 1e-6), rp = H - 1, last = 0, next = 480 / fsI, sum = 0, wob = 0, again = 0;
            long got = 0, pk = 1; int acc = 0, holes = 0; bool primed = false, off = false; var av = new Queue<double>(); double nb = 0;
            for (long n = 0; n * cb < S * 48000; n++)
            {
                double t = n * cb / 48000.0;
                while (next <= t) { got += 480; last = next; pk++; next = Math.Max(next, pk * 480 / fsI + 0.004 * rnd.NextDouble()); }
                if (!off && t > Off) { off = true; got = 0; rp = 0; primed = false; av.Clear(); sum = 0; }   // la sorgente riparte
                double ahead = Math.Min((t - last) * 48000, 960);
                for (acc += cb; acc >= B; acc -= B, ahead += B)
                {
                    int avail = (int)(got - (long)rp); if (!primed) { if (avail < T) continue; primed = true; g.Reset(false); rp = Math.Max(rp, H - 1); nb = 0; }
                    double a = g.Next(avail, T, 48000, B, ahead); if (rp + B * (1 + a) + H + 1 > got) holes++; rp += (1 + a) * B; nb++;
                    // media su 0,34 s contro la stessa 2,7 s dopo
                    av.Enqueue(a); sum += a; if (av.Count > 512) sum -= av.Dequeue();
                    if (av.Count == 512) { var w = av.ToArray(); double m0 = 0, m1 = 0; if (nb % 64 == 0) { for (int i = 0; i < 64; i++) { m0 += w[i]; m1 += w[448 + i]; } wob = Math.Max(wob, Math.Abs(m1 - m0) / 64 * 1e6); } }
                    if (off && t < Off + 2) again = a * 1e6;
                }
            }
            return (wob, holes, again, g.Adj * 1e6);
        }
        foreach (double ppm in new[] { 0.0, 50, -100, 300 })
        { double w = 0; int h = 0; foreach (int cb in new[] { 441, 480, 1024 }) { var l = Listen(ppm, cb, cb); w = Math.Max(w, l.wob); h += l.holes; } double max = 15 + Math.Abs(ppm) * 0.1; Check(w < max && h == 0, $"ascolto con orologi diversi di {ppm} ppm: la velocità cambia al massimo di {w:0} ppm in 2,7 s (limite {max:0}), buchi {h}"); }
        foreach (double ppm in new[] { 1500.0, -1500 }) { var l = Listen(ppm, 480, 7); Check(l.holes == 0, $"ascolto con orologi lontanissimi ({ppm} ppm): nessun buco"); }
        var re = Listen(-100, 480, 9); Check(Math.Abs(re.again + 100) < 30, $"ascolto: quando la musica riparte dopo 4 minuti la differenza tra gli orologi è già nota ({re.again:0} ppm su -100)");
        foreach (double ppm in new[] { 0.0, 100, -100, 300, -300 })
        { var m = Run(true, ppm, 90); Check(Math.Abs(m.ms) < 1e-9 && m.spread == 0 && m.holes == 0, $"misura con orologi diversi di {ppm} ppm: velocità fissa per 90 s, nessun buco"); }
        var far = Run(true, -600, 45); Check(far.holes == 0, "misura con orologi molto lontani (-600 ppm, più di qualsiasi scheda): nessun buco per 45 s");
        var after = Run(false, 100, 900); Check(after.holes == 0 && Math.Abs(after.tail - 100) < 60, $"ascolto: si aggancia alla differenza vera ({after.tail:0} ppm su 100)");
        return ok;
    }
}

public sealed class Engine : IDisposable
{
    public const int Block = 256;
    readonly Action<object> emit;
    MMDevice inDev, outDev;
    WasapiLoopbackCapture cap;
    WasapiOut wout;
    AsioOut asio;
    OutProvider prov;
    string modeUsed = "shared", fmtUsed = ""; double outLatMs = 20;
    // uscita codificata AC3 / E-AC-3 (sperimentale, Bitstream.cs): null = percorso normale PCM
    string bitsCodec; Bitstream bits; BitstreamProvider bprov;
    readonly object lk = new(), stopLk = new();
    public GraphConfig Config;
    Graph graph;
    // FIFO di ingresso (8 canali, ordine Cinema)
    double[][] fifo = new double[8][]; int fifoLen, fifoCap = 1 << 16; double readPos;
    int[] inMap = new int[0];                 // canale del dispositivo -> canale Cinema (o -1)
    int[] outMap = new int[0], outBase = new int[0];   // canale del dispositivo di uscita <- canale Cinema (o -1); outBase = solo dalla maschera di Windows
    // i sub in più escono sui canali della scheda scelti nel programma (anche oltre l'ottavo)
    int[] EffMap(GraphConfig c) => ApplySubOut(outBase, c?.SubOut);
    internal static int[] ApplySubOut(int[] b, int[][] subOut)
    {
        var m = (int[])b.Clone();
        if (subOut != null) foreach (var p in subOut) if (p != null && p.Length == 2 && p[0] >= 0 && p[0] < m.Length && p[1] >= Graph.IN && p[1] < Graph.CH) m[p[0]] = p[1];
        return m;
    }
    // ASIO: ordine esplicito delle uscite del driver, indipendente dall'endpoint di Windows (che può essere stereo).
    // È lo stesso ordine WAV/Windows del 7.1 usato in WASAPI, in CamillaDSP («wav») e nel selettore dei sub:
    // 1 L, 2 R, 3 C, 4 LFE, 5-6 posteriori, 7-8 laterali (surround del 5.1); dalla 9 in poi libere per i sub in più.
    internal static int[] AsioOrder(int ch)
    {
        var m = Enumerable.Repeat(-1, Math.Max(0, ch)).ToArray();
        int[] o = ch >= 8 ? new[] { 0, 1, 2, 3, 6, 7, 4, 5 } : ch >= 6 ? new[] { 0, 1, 2, 3, 4, 5 } : ch >= 4 ? new[] { 0, 1, 4, 5 } : ch == 3 ? new[] { 0, 1, 3 } : new[] { 0, 1 };
        for (int i = 0; i < o.Length && i < m.Length; i++) m[i] = o[i];
        return m;
    }
    // mappa ASIO scelta dall'utente: per ogni canale RoomCurve (0-7) l'uscita fisica del driver (0-based, -1 = non collegato).
    // Senza scelta (null) vale l'ordine A. Conflitti e uscite fuori dal driver: la prima cassa vince, le altre restano scollegate.
    internal static int[] AsioMap(int ch, int[] user)
    {
        if (user == null || user.Length == 0) return AsioOrder(ch);
        var m = Enumerable.Repeat(-1, Math.Max(0, ch)).ToArray();
        for (int k = 0; k < Math.Min(8, user.Length); k++)
        {
            int o = user[k];
            if (o >= 0 && o < m.Length && m[o] < 0) m[o] = k;
        }
        return m;
    }
    internal static bool OutMapSelfTest(Action<string> log)
    {
        bool ok = true; void T(bool c, string n) { log((c ? "OK  " : "NO  ") + "mappa uscite: " + n); ok &= c; }
        bool Eq(int[] a, params int[] b) => a.Length == b.Length && a.Zip(b, (x, y) => x == y).All(z => z);
        T(Eq(AsioOrder(8), 0, 1, 2, 3, 6, 7, 4, 5), "ASIO 8 canali = ordine WAV 7.1 anche con endpoint Windows stereo");
        T(Eq(AsioOrder(10), 0, 1, 2, 3, 6, 7, 4, 5, -1, -1), "ASIO 10 canali: uscite 9-10 libere");
        T(Eq(AsioOrder(6), 0, 1, 2, 3, 4, 5) && Eq(AsioOrder(2), 0, 1) && Eq(AsioOrder(4), 0, 1, 4, 5), "ASIO 6/4/2 canali");
        var m = ApplySubOut(AsioOrder(8), new[] { new[] { 4, 8 } });
        T(Eq(m, 0, 1, 2, 3, 8, 7, 4, 5), "5.1 + Sub 2 sull'uscita 5 (indice interno 8)");
        T(Eq(ApplySubOut(AsioOrder(8), new[] { new[] { 9, 8 }, new[] { 2, 3 }, new[] { 1, 99 } }), 0, 1, 2, 3, 6, 7, 4, 5), "sub fuori dal driver o non validi: ignorati");
        T(Eq(ApplySubOut(AsioOrder(10), new[] { new[] { 8, 8 }, new[] { 9, 9 } }), 0, 1, 2, 3, 6, 7, 4, 5, 8, 9), "Sub 2 e 3 sulle uscite 9 e 10");
        T(Eq(AsioMap(8, null), 0, 1, 2, 3, 6, 7, 4, 5), "mappa ASIO senza scelta = ordine A");
        // XMOS con 3 coppie collegate: surround 5.1 (canali 4,5) sulle uscite 5-6 (indici 4,5), posteriori scollegati
        T(Eq(AsioMap(8, new[] { 0, 1, 2, 3, 4, 5, -1, -1 }), 0, 1, 2, 3, 4, 5, -1, -1), "mappa ASIO personalizzata: surround sulle uscite 5-6");
        T(Eq(AsioMap(6, new[] { 0, 1, 2, 3, 4, 4, 9, 0 }), 0, 1, 2, 3, 4, -1), "mappa ASIO: conflitti e uscite fuori dal driver ignorati");
        return ok;
    }
    int inCh, outCh; double inRate, outRate;
    public bool Running { get; private set; }
    public Action<Action> Post = a => Task.Run(a);   // dove eseguire Stop quando la scheda si ferma (il programma usa il suo thread STA)
    // misure
    readonly double[] inPeak = new double[8], outPeak = new double[8];
    readonly ClockReg reg = new ClockReg(); bool primed;
    long lastPkt; double ahead;                // arrivo dell'ultimo pacchetto e campioni non ancora consegnati (vedi ClockReg.Next)
    SincResampler rs = new SincResampler(1.0);   // ricampionatore di qualità (vedi Dsp.cs)
    int target = 2048;
    double stereoMs = 0, fillMs = 0;
    long underruns;
    // passaggi senza scatti: dissolvenza quando la sorgente si ferma o riparte, e tra un grafo e il nuovo
    const int Fade = 192;                     // ~4 ms
    int fadeIn;
    Graph oldGraph; int xPos; const int XBlocks = 16;   // ~85 ms di dissolvenza incrociata quando cambia la configurazione
    readonly double[][] blkOld = Enumerable.Range(0, Graph.CH).Select(_ => new double[Block]).ToArray();

    public Engine(Action<object> emit)
    {
        this.emit = emit;
        for (int k = 0; k < 8; k++) fifo[k] = new double[fifoCap];
    }

    public static object ListDevices()
    {
        var en = new MMDeviceEnumerator();
        var list = new List<object>();
        string defId = "";
        try { defId = en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia).ID; } catch { }
        foreach (var d in en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            int ch = 0, rate = 0;
            try { var f = d.AudioClient.MixFormat; ch = f.Channels; rate = f.SampleRate; } catch { }
            list.Add(new { id = d.ID, name = d.FriendlyName, ch, rate, isDefault = d.ID == defId });
        }
        string[] asioNames = new string[0];
        try { asioNames = AsioOut.GetDriverNames(); } catch { }
        return new { ev = "devices", render = list, asio = asioNames };
    }

    // Posizioni dei canali (maschera WAVEFORMATEXTENSIBLE) -> ordine Cinema L R C LFE Ls Rs Lr Rr
    static int[] MapByMask(WaveFormat f)
    {
        int ch = f.Channels; var map = new int[ch];
        int mask = 0;
        if (f is WaveFormatExtensible) { try { mask = (int)typeof(WaveFormatExtensible).GetField("dwChannelMask", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)?.GetValue(f); } catch { mask = 0; } }
        if (mask == 0) { for (int i = 0; i < ch; i++) map[i] = i < 8 ? i : -1; if (ch == 2) { map[0] = 0; map[1] = 1; } return map; }
        bool hasSide = (mask & 0x600) != 0;
        int idx = 0;
        for (int bit = 0; bit < 32 && idx < ch; bit++)
        {
            if ((mask & (1 << bit)) == 0) continue;
            int c = bit switch
            {
                0 => 0, 1 => 1, 2 => 2, 3 => 3,
                4 => hasSide ? 6 : 4,      // posteriore sinistro
                5 => hasSide ? 7 : 5,      // posteriore destro
                9 => 4, 10 => 5,           // laterali
                _ => -1
            };
            map[idx++] = c;
        }
        for (; idx < ch; idx++) map[idx] = -1;
        return map;
    }

    public string CurrentInId => inDev?.ID;
    public string CurrentOutId => outDev?.ID;
    // stessa scheda anche se Windows le ha dato un nuovo ID dopo il ricollegamento:
    // prima per ID attivo, altrimenti per nome esatto solo se è unico (mai scegliere a caso)
    static MMDevice Resolve(MMDeviceEnumerator en, string id, string name)
    {
        var active = en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active).ToList();
        var byId = active.FirstOrDefault(d => d.ID == id);
        if (byId != null) return byId;
        if (!string.IsNullOrWhiteSpace(name))
        {
            var byName = active.Where(d => string.Equals(d.FriendlyName?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            if (byName.Count == 1) return byName[0];
        }
        throw new Exception("Scheda audio non collegata" + (string.IsNullOrWhiteSpace(name) ? "" : ": " + name) + " (dispositivo cambiato)");
    }
    // la scheda scelta è ancora presente e attiva? (il driver ASIO a volte non segnala lo scollegamento:
    // il motore resterebbe «attivo» ma muto, e la ripresa automatica non partirebbe mai)
    public static bool DevicesPresent(string inId, string outId, string inName, string outName, string mode, string asioName)
    {
        try
        {
            var en = new MMDeviceEnumerator();
            Resolve(en, inId, inName); Resolve(en, outId, outName);
            if (mode == "asio" && !string.IsNullOrEmpty(asioName) && Array.IndexOf(AsioOut.GetDriverNames(), asioName) < 0) return false;
            return true;
        }
        catch { return false; }
    }

    public void Start(string inId, string outId, string mode = "exclusive", string asioName = null, int[] asioMap = null, string inName = null, string outName = null, bool strictAsio = false, string bitstream = null)
    {
        Stop();
        var en = new MMDeviceEnumerator();
        inDev = Resolve(en, inId, inName); outDev = Resolve(en, outId, outName);
        if (inDev.ID == outDev.ID) throw new Exception("La sorgente e l'uscita non possono essere la stessa scheda (l'audio entrerebbe in loop)");
        var outFmt = outDev.AudioClient.MixFormat;
        outCh = outFmt.Channels; outRate = outFmt.SampleRate;
        outBase = MapByMask(outFmt); outMap = EffMap(Config);   // 7.1: Windows mette prima i posteriori e poi i laterali (anche con ASIO si usa lo stesso ordine dei canali)
        bitsCodec = bitstream == "ac3" || bitstream == "eac3" ? bitstream : null;
        if (bitsCodec != null) { outCh = 6; outRate = 48000; outBase = new[] { 0, 1, 2, 3, 4, 5 }; outMap = outBase; }   // codificato: sempre 5.1 a 48 kHz (L R C LFE Ls Rs)
        cap = new WasapiLoopbackCapture(inDev);
        var inFmt = cap.WaveFormat;
        if (inFmt.Encoding != WaveFormatEncoding.IeeeFloat && !(inFmt is WaveFormatExtensible && inFmt.BitsPerSample == 32))
            throw new Exception("Formato della scheda virtuale non supportato: " + inFmt);
        inCh = inFmt.Channels; inRate = inFmt.SampleRate; inMap = MapByMask(inFmt);
        lock (lk)
        {
            fifoLen = 0; readPos = 0; primed = false; reg.Reset(true); rs = new SincResampler(inRate / outRate);
            target = Math.Max(2048, (int)(inRate * 0.060));     // 60 ms di margine contro i ritardi della cattura
            graph = Config != null ? new Graph(Config, outRate, Block) : null; oldGraph = null; fadeIn = 0;
        }
        cap.DataAvailable += OnData;
        cap.RecordingStopped += (s, e) => { if (Running) { emit(new { ev = "error", msg = "Cattura fermata: " + (e.Exception?.Message ?? "dispositivo cambiato") }); Post(Stop); } };
        string warn = null;
        if (bitsCodec != null)
        {
            try { warn = OpenBitstream(); mode = bitsCodec; }
            catch { CloseOut(); try { cap?.Dispose(); } catch { } cap = null; throw; }
        }
        else if (mode == "asio")
        {
            try { OpenAsio(asioName, asioMap); }
            catch (Exception ex)
            {
                // nella ripresa automatica niente ripiego WASAPI: partirebbe sulla strada sbagliata
                // e non tornerebbe più in ASIO quando la scheda ricompare; meglio riprovare tra 3 s
                if (strictAsio) { CloseOut(); throw; }
                CloseOut(); warn = "ASIO non disponibile (" + ex.Message + "): uso WASAPI esclusivo"; mode = "exclusive";
                outCh = outFmt.Channels; outBase = MapByMask(outFmt); outMap = EffMap(Config);   // di nuovo la mappa dell'endpoint di Windows
            }
        }
        if (bitsCodec == null && mode == "exclusive")
        {
            try { OpenExclusive(outFmt); }
            catch (Exception ex) { CloseOut(); warn = "La scheda non accetta il modo esclusivo (" + ex.Message + "): uso il modo condiviso di Windows"; mode = "shared"; }
        }
        if (bitsCodec == null && mode == "shared") OpenWasapi(outFmt, AudioClientShareMode.Shared, outFmt);
        modeUsed = mode;
        cap.StartRecording();
        if (asio != null) asio.Play(); else wout.Play();
        Running = true;
        if (warn != null) emit(new { ev = "error", msg = warn });
        emit(new
        {
            ev = "status", running = true,
            input = new { id = inDev.ID, name = inDev.FriendlyName, ch = inCh, rate = inRate },
            output = new { id = outDev.ID, name = modeUsed == "asio" ? "ASIO: " + asioName : outDev.FriendlyName, ch = outCh, rate = outRate, mode = modeUsed, format = fmtUsed },
            map = inMap, inputMap = inMap,
            outputBase = outBase,   // uscita della scheda -> canale interno (0-7 L R C LFE SL SR BL BR, -1 libera), senza i sub in più
            outputMap = outMap      // mappa effettiva, con i sub in più (8 = Sub 2, 9 = Sub 3…)
        });
    }

    void Stopped(Exception ex) { if (Running) { emit(new { ev = "error", msg = "Uscita fermata: " + (ex?.Message ?? "dispositivo cambiato") }); Post(Stop); } }   // il motore riprova da solo ogni 3 s
    void CloseOut()
    {
        try { wout?.Stop(); } catch { }
        try { wout?.Dispose(); } catch { }
        try { asio?.Stop(); } catch { }
        try { asio?.Dispose(); } catch { }
        try { bits?.Dispose(); } catch { }
        wout = null; asio = null; bits = null; bprov = null;
    }
    // uscita codificata: formato IEC 61937 in modo esclusivo (mai il mixer di Windows, che rovinerebbe il flusso)
    string OpenBitstream()
    {
        string ff = Bitstream.FindFfmpeg() ?? throw new Exception("Codificatore non trovato (ffmpeg.exe accanto a RoomCurveEngine.exe)");
        bool e3 = bitsCodec == "eac3"; string name = e3 ? "E-AC-3" : "AC3", warn = null;
        var ac = outDev.AudioClient;
        WaveFormat f = Bitstream.FormatFor(bitsCodec);
        bool ok = false; try { ok = ac.IsFormatSupported(AudioClientShareMode.Exclusive, f); } catch { }
        if (!ok && !e3)
        {
            var pcm = Bitstream.PcmCarrier(); bool ok2 = false; try { ok2 = ac.IsFormatSupported(AudioClientShareMode.Exclusive, pcm); } catch { }
            if (ok2) { f = pcm; ok = true; warn = "La scheda non dichiara l'AC3: lo mando dentro un PCM a 2 canali. Funziona con molti amplificatori collegati in ottico; con l'HDMI di solito no."; }
        }
        if (!ok) throw new Exception(name + ": la scheda d'uscita non accetta l'audio codificato in modo esclusivo. Scegli l'uscita ottica o HDMI collegata all'amplificatore" + (e3 ? " (l'E-AC-3 passa solo dall'HDMI)" : "") + ".");
        bits = new Bitstream(ff, bitsCodec);
        bits.OnDead = msg => { if (Running) { emit(new { ev = "error", msg = name + ": il codificatore si è fermato" + (string.IsNullOrWhiteSpace(msg) ? "" : " (" + msg + ")") }); Post(Stop); } };
        bprov = new BitstreamProvider(this, bits, f);
        double buf = 30;
        wout = new WasapiOut(outDev, AudioClientShareMode.Exclusive, true, (int)buf);
        wout.PlaybackStopped += (s, e) => Stopped(e.Exception);
        wout.Init(bprov);
        outLatMs = buf + bits.LatencyMs;
        fmtUsed = (e3 ? "E-AC-3 5.1, 1024 kbit/s" : "AC3 5.1, 640 kbit/s") + " in IEC 61937 · " + f.SampleRate + " Hz";
        return warn;
    }
    void OpenWasapi(WaveFormat devFmt, AudioClientShareMode sm, WaveFormat mixFmt)
    {
        prov = new OutProvider(this, devFmt, outCh);
        outLatMs = sm == AudioClientShareMode.Exclusive ? 10 : 20;
        wout = new WasapiOut(outDev, sm, true, (int)outLatMs);
        wout.PlaybackStopped += (s, e) => Stopped(e.Exception);
        wout.Init(prov);
        fmtUsed = DescribeFmt(devFmt);
    }
    // Esclusivo: si cerca un formato che la scheda accetta così com'è (prima float 32 bit, poi intero 32, 24, 16 bit),
    // stessa frequenza e stessi canali impostati in Windows. Così Windows non tocca il suono.
    void OpenExclusive(WaveFormat mix)
    {
        int mask = ReadMask(mix); if (mask == 0) mask = DefaultMask(outCh);
        var tries = new (int bits, int valid, bool flt)[] { (32, 32, true), (32, 32, false), (32, 24, false), (24, 24, false), (16, 16, false) };
        var ac = outDev.AudioClient;
        foreach (var t in tries)
        {
            var f = MakeFmt((int)outRate, t.bits, t.valid, outCh, mask, t.flt);
            bool ok = false; try { ok = ac.IsFormatSupported(AudioClientShareMode.Exclusive, f); } catch { }
            if (!ok) continue;
            OpenWasapi(f, AudioClientShareMode.Exclusive, mix);
            return;
        }
        throw new Exception("nessun formato accettato a " + outRate + " Hz, " + outCh + " canali");
    }
    // ASIO: collegamento diretto al driver della scheda (il nome si sceglie nel programma)
    void OpenAsio(string name, int[] asioMap = null)
    {
        var names = AsioOut.GetDriverNames();
        if (names.Length == 0) throw new Exception("nessun driver ASIO installato");
        if (string.IsNullOrEmpty(name) || Array.IndexOf(names, name) < 0) name = names[0];
        asio = new AsioOut(name);
        // con ASIO si possono usare tutte le uscite del driver (fino a 16): servono per i sub in più
        int ch = Math.Min(16, asio.DriverOutputChannelCount);
        if (ch < 2) throw new Exception("il driver non ha uscite");
        // conta e ordine delle uscite vengono dal driver ASIO, non dall'endpoint di Windows (issue #9: endpoint stereo + scheda a 8 canali)
        outCh = ch; outBase = AsioMap(ch, asioMap); outMap = EffMap(Config);
        if (!asio.IsSampleRateSupported((int)outRate)) throw new Exception("il driver non accetta " + outRate + " Hz");
        var f = WaveFormat.CreateIeeeFloatWaveFormat((int)outRate, ch);
        prov = new OutProvider(this, f, ch);
        asio.PlaybackStopped += (s, e) => Stopped(e.Exception);
        asio.Init(prov);
        outLatMs = Math.Round(asio.FramesPerBuffer * 1000.0 / outRate, 1);
        fmtUsed = "ASIO " + name + ", " + ch + " canali, buffer " + asio.FramesPerBuffer;
    }
    static readonly System.Reflection.BindingFlags NP = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    static int ReadMask(WaveFormat f) { try { return f is WaveFormatExtensible ? (int)typeof(WaveFormatExtensible).GetField("dwChannelMask", NP).GetValue(f) : 0; } catch { return 0; } }
    static int DefaultMask(int ch) => ch switch { 1 => 0x4, 2 => 0x3, 4 => 0x33, 6 => 0x3F, 8 => 0x63F, _ => (1 << ch) - 1 };
    static WaveFormat MakeFmt(int rate, int bits, int valid, int ch, int mask, bool flt)
    {
        var f = new WaveFormatExtensible(rate, bits, ch);
        var t = typeof(WaveFormatExtensible);
        t.GetField("dwChannelMask", NP)?.SetValue(f, mask);
        t.GetField("wValidBitsPerSample", NP)?.SetValue(f, (short)valid);
        t.GetField("subFormat", NP)?.SetValue(f, new Guid(flt ? "00000003-0000-0010-8000-00aa00389b71" : "00000001-0000-0010-8000-00aa00389b71"));
        return f;
    }
    static string DescribeFmt(WaveFormat f)
    {
        bool flt = f.Encoding == WaveFormatEncoding.IeeeFloat;
        if (f is WaveFormatExtensible) try { flt = (Guid)typeof(WaveFormatExtensible).GetField("subFormat", NP).GetValue(f) == new Guid("00000003-0000-0010-8000-00aa00389b71"); } catch { }
        return (flt ? "float " : "intero ") + f.BitsPerSample + " bit, " + f.SampleRate + " Hz, " + f.Channels + " canali";
    }

    public void Stop()
    {
        bool was;
        lock (stopLk) { was = Running; Running = false; }
        try { cap?.StopRecording(); } catch { }
        try { cap?.Dispose(); } catch { }
        cap = null;
        CloseOut();
        if (was) emit(new { ev = "status", running = false });
    }

    public void SetConfig(GraphConfig c)
    {
        var g = new Graph(c, outRate > 0 ? outRate : 48000, Block);
        lock (lk)
        {
            g.UpActive = c.Upmix == "on" || (c.Upmix == "auto" && graph != null && graph.UpActive);
            g.UpFill = c.Upmix == "auto" && graph != null && graph.UpFill;
            if (graph != null) { g.CopyStateFrom(graph); if (Running) { oldGraph = graph; xPos = 0; } }
            Config = c; graph = g; if (outBase.Length > 0) outMap = bitsCodec != null ? outBase : EffMap(c);   // codificato: solo i 6 canali del 5.1
        }
        if (Running && outBase.Length > 0) emit(new { ev = "outmap", outputMap = outMap });   // per lo stato: la mappa cambia quando cambiano i sub in più
    }
    public void SetVolume(double db, bool mute)
    {
        lock (lk) { if (Config != null) { Config.MasterDb = db; Config.Mute = mute; } if (graph != null) graph.Master = mute ? 0 : Math.Pow(10, db / 20); }
    }

    void OnData(object s, WaveInEventArgs e)
    {
        int frames = e.BytesRecorded / (4 * inCh);
        if (frames <= 0) return;
        var span = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(e.Buffer.AsSpan(0, frames * 4 * inCh));
        lock (lk)
        {
            if (fifoLen + frames > fifoCap) { fifoLen = 0; readPos = 0; primed = false; fadeIn = 0; }   // troppo pieno: riparte
            for (int f = 0; f < frames; f++)
            {
                int w = fifoLen + f;
                for (int k = 0; k < 8; k++) fifo[k][w] = 0;
                for (int c = 0; c < inCh; c++) { int m = inMap[c]; if (m >= 0) { double v = span[f * inCh + c]; fifo[m][w] += v; double a = Math.Abs(v); if (a > inPeak[m]) inPeak[m] = a; } }
            }
            fifoLen += frames; lastPkt = System.Diagnostics.Stopwatch.GetTimestamp();
        }
    }

    // Prende Block campioni (al ritmo dell'uscita) dalla FIFO con il ricampionatore a sinc e rapporto adattivo
    readonly double[][] blkIn = Enumerable.Range(0, 8).Select(_ => new double[Block]).ToArray();
    readonly double[][] blkOut = Enumerable.Range(0, Graph.CH).Select(_ => new double[Block]).ToArray();
    void ZeroIn() { for (int k = 0; k < 8; k++) Array.Clear(blkIn[k], 0, Block); }
    // Riempie sempre un blocco: quando la sorgente si ferma (cambio di file, pausa: la cattura loopback smette di mandare dati)
    // il segnale scende a zero con una breve dissolvenza e il DSP continua a lavorare sul silenzio, così filtri e code dei FIR
    // si spengono da soli invece di interrompersi di colpo. Quando i dati tornano si riparte con una dissolvenza in entrata.
    void Pull()
    {
        double baseRatio = inRate / outRate;
        // si entra o si esce dalla misura: si riparte con la riserva piena (nessun suono in corso: gli sweep partono dopo più di mezzo secondo)
        if (reg.SetHold(Config != null && Config.Measuring)) { fifoLen = 0; readPos = 0; primed = false; }
        int avail = fifoLen - (int)readPos;
        if (!primed)
        {
            if (avail < target) { ZeroIn(); return; }
            primed = true; reg.Reset(false); fadeIn = Fade; readPos = Math.Max(readPos, SincResampler.H - 1);   // servono H-1 campioni prima
        }
        double r = baseRatio * (1 + reg.Next(avail, target, outRate, Block, ahead));   // regolatore degli orologi (ClockReg)
        const int SH = SincResampler.H, SW = SincResampler.W; var K = rs.K;
        int need = (int)Math.Ceiling(readPos + r * Block) + SH + 1;
        bool starving = need >= fifoLen;
        double p = readPos; int real = 0;
        for (int i = 0; i < Block; i++, p += r)
        {
            int i0 = (int)p;
            if (starving && i0 + SH >= fifoLen) { for (int k = 0; k < 8; k++) blkIn[k][i] = 0; continue; }
            real = i + 1;
            rs.Kernel(p - i0);
            int s0 = Math.Max(0, i0 - SH + 1);
            for (int k = 0; k < 8; k++)
            {
                var x = fifo[k]; double y = 0;
                for (int j = 0; j < SW; j++) y += K[j] * x[s0 + j];
                blkIn[k][i] = y;
            }
        }
        if (fadeIn > 0)
        {
            int n = Math.Min(Block, fadeIn);
            for (int i = 0; i < n; i++) { double g = 1.0 - (fadeIn - i) / (double)Fade; for (int k = 0; k < 8; k++) blkIn[k][i] *= g; }
            fadeIn -= n;
        }
        if (starving)
        {
            // la sorgente si è fermata: dissolvenza in uscita sugli ultimi campioni veri, poi silenzio
            int f = Math.Min(Fade, real); double lvl = 0;
            for (int j = 0; j < f; j++) { double g = (f - j) / (double)(f + 1); int i = real - f + j; for (int k = 0; k < 8; k++) { lvl = Math.Max(lvl, Math.Abs(blkIn[k][i])); blkIn[k][i] *= g; } }
            if (lvl > 1e-3) underruns++;          // conta solo le interruzioni con audio in corso, non le pause
            fifoLen = 0; readPos = 0; primed = false;
            return;
        }
        readPos = p;
        // compatta la FIFO tenendo i campioni prima che servono al ricampionatore
        int drop = (int)readPos - SH;
        if (drop > 4096)
        {
            for (int k = 0; k < 8; k++) Array.Copy(fifo[k], drop, fifo[k], 0, fifoLen - drop);
            fifoLen -= drop; readPos -= drop;
        }
    }

    // Rileva il tipo d'ingresso per All Channels automatico (stessa logica di app/camilla.js detectAllChannels):
    // solo stereo da 2 s -> matrice stereo su tutte le casse; film 5.1 su impianto 7.1 (posteriori muti da 2 s)
    // -> posteriori = surround allo stesso livello; altrimenti canali nativi com'erano.
    void DetectStereo()
    {
        if (Config == null || Config.Upmix != "auto" || graph == null) return;
        double front = 0, mid = 0, rear = 0;
        for (int i = 0; i < Block; i++)
        {
            front = Math.Max(front, Math.Max(Math.Abs(blkIn[0][i]), Math.Abs(blkIn[1][i])));
            for (int k = 2; k < 6; k++) mid = Math.Max(mid, Math.Abs(blkIn[k][i]));
            rear = Math.Max(rear, Math.Max(Math.Abs(blkIn[6][i]), Math.Abs(blkIn[7][i])));
        }
        double ms = Block * 1000.0 / outRate;
        // stereo solo se gli altri canali sono silenzio digitale: i surround di un film 5.1 possono essere molto bassi ma non zero
        if (mid >= 1e-4 || rear >= 1e-4) stereoMs = 0;
        else if (front > 0.003 && mid < 1e-5 && rear < 1e-5) stereoMs += ms;
        if (rear >= 1e-4) fillMs = 0;
        else if (Config.Layout >= 8 && mid >= 1e-4 && rear < 1e-5) fillMs += ms;
        bool stereo = stereoMs >= 2000, fill = !stereo && fillMs >= 2000;
        if ((stereo || fill) != graph.UpActive || fill != graph.UpFill)
        {
            bool was = graph.UpActive;
            graph.SetUpMode(stereo || fill, fill);
            if (was != graph.UpActive) emit(new { ev = "upmix", active = graph.UpActive });
        }
    }

    readonly Queue<double[]> outQ = new();   // blocchi interleaved pronti
    double[] cur; int curPos;
    public int Render(float[] dst, int frames, int chOut)
    {
        int written = 0;
        lock (lk)
        {
            // al massimo 20 ms: se la sorgente si ferma il conto non deve crescere
            ahead = Math.Min(System.Diagnostics.Stopwatch.GetElapsedTime(lastPkt).TotalSeconds, 0.02) * inRate;
            while (written < frames)
            {
                if (cur == null || curPos >= Block)
                {
                    Pull(); ahead += Block * inRate / outRate;   // i blocchi dopo il primo, nella stessa richiesta, suonano più tardi
                    DetectStereo();
                    if (graph != null)
                    {
                        graph.Process(blkIn, blkOut);
                        if (oldGraph != null)
                        {
                            // dissolvenza incrociata dal vecchio grafo al nuovo: niente scatti quando cambiano preset o impostazioni
                            oldGraph.Process(blkIn, blkOld);
                            double tot = XBlocks * (double)Block;
                            for (int i = 0; i < Block; i++) { double t = Math.Min(1, (xPos + i) / tot); for (int k = 0; k < Graph.CH; k++) blkOut[k][i] = blkOld[k][i] * (1 - t) + blkOut[k][i] * t; }
                            xPos += Block; if (xPos >= tot) oldGraph = null;
                        }
                    }
                    else { for (int k = 0; k < 8; k++) Array.Copy(blkIn[k], blkOut[k], Block); for (int k = 8; k < Graph.CH; k++) Array.Clear(blkOut[k], 0, Block); }
                    const int C = Graph.CH;
                    cur ??= new double[Block * C];
                    for (int i = 0; i < Block; i++) for (int k = 0; k < C; k++) { double v = blkOut[k][i]; cur[i * C + k] = v; if (k < 8) { double a = Math.Abs(v); if (a > outPeak[k]) outPeak[k] = a; } }
                    curPos = 0;
                }
                int n = Math.Min(frames - written, Block - curPos);
                for (int i = 0; i < n; i++)
                {
                    int src = (curPos + i) * Graph.CH, dst0 = (written + i) * chOut;
                    for (int c = 0; c < chOut; c++) { int m = c < outMap.Length ? outMap[c] : -1; dst[dst0 + c] = m >= 0 ? (float)Math.Clamp(cur[src + m], -1.0, 1.0) : 0f; }
                }
                curPos += n; written += n;
            }
        }
        return frames;
    }

    public object Meters()
    {
        lock (lk)
        {
            var r = new
            {
                ev = "meters",
                inp = inPeak.Select(v => Math.Round(v, 4)).ToArray(),
                outp = outPeak.Select(v => Math.Round(v, 4)).ToArray(),
                fill = fifoLen - (int)readPos, target, adj = Math.Round(reg.Adj * 1e6, 1), drift = Math.Round(reg.Drift * 1e6, 1), under = underruns, bitsUnder = bits?.Under ?? 0,   // drift: solo la parte lenta = differenza vera tra i due orologi
                up = graph?.UpActive ?? false,
                latencyMs = Math.Round(((fifoLen - readPos) / Math.Max(1, inRate) + (double)Block / Math.Max(1, outRate)) * 1000 + outLatMs, 0)
            };
            Array.Clear(inPeak, 0, 8); Array.Clear(outPeak, 0, 8);
            return r;
        }
    }

    public void Dispose() => Stop();

    // Dà alla scheda i campioni nel formato che vuole: float 32, intero 32 (anche 24 dentro 32), intero 24, intero 16
    sealed class OutProvider : IWaveProvider
    {
        readonly Engine e; float[] tmp = new float[0]; readonly int ch, bytes; readonly bool flt;
        uint rnd = 22222;   // dither TPDF a 16 bit: due numeri casuali uniformi, ±1 LSB, niente distorsione da arrotondamento sui suoni piani
        double R01() { rnd ^= rnd << 13; rnd ^= rnd >> 17; rnd ^= rnd << 5; return rnd / 4294967296.0; }
        public WaveFormat WaveFormat { get; }
        public OutProvider(Engine e, WaveFormat f, int channels)
        {
            this.e = e; WaveFormat = f; ch = channels; bytes = f.BitsPerSample / 8;
            flt = f.Encoding == WaveFormatEncoding.IeeeFloat;
            if (f is WaveFormatExtensible) try { flt = (Guid)typeof(WaveFormatExtensible).GetField("subFormat", NP).GetValue(f) == new Guid("00000003-0000-0010-8000-00aa00389b71"); } catch { }
        }
        public int Read(byte[] buffer, int offset, int count)
        {
            int frames = count / (bytes * ch), n = frames * ch;
            if (tmp.Length < n) tmp = new float[n];
            e.Render(tmp, frames, ch);
            if (flt && bytes == 4) { Buffer.BlockCopy(tmp, 0, buffer, offset, n * 4); return n * 4; }
            int o = offset;
            for (int i = 0; i < n; i++)
            {
                double v = Math.Clamp((double)tmp[i], -1.0, 1.0);
                if (bytes == 4) { int x = (int)Math.Clamp(Math.Round(v * 2147483647.0), int.MinValue, int.MaxValue); buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); buffer[o + 2] = (byte)(x >> 16); buffer[o + 3] = (byte)(x >> 24); }
                else if (bytes == 3) { int x = (int)Math.Clamp(Math.Round(v * 8388607.0), -8388608, 8388607); buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); buffer[o + 2] = (byte)(x >> 16); }
                else { int x = (int)Math.Clamp(Math.Round(v * 32767.0 + R01() - R01()), -32768, 32767); buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); }
                o += bytes;
            }
            return n * bytes;
        }
    }
}
