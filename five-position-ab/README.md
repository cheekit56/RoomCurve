# Five-position 5.2 bass A/B on RoomCurve 3.24.0

This is a real-room fixture for offline prediction, not a calibration to import. No sound is played. The baseline is **legacy mode in the same v3.24.0 code**, not a complete comparison of two installations. Both runs use the official compute and calCore functions. Only M.sb changes within each pair. This is the switch set by Recalculate the bass.

![Five main channels including redirected bass and support](curves.svg)

## Reproduce

Use Node.js 24 and Git. From this folder in a normal, non-shallow checkout of this branch run

    node run.cjs ..
    node report.cjs

The script reads the official tag commit 50b20b209089b246cc66605b28d64e8b73b92515 from the local Git object database. The second argument can instead point to any RoomCurve clone containing this commit. It never launches Electron or the playback engine. Outputs are written only in the current folder. For the two main runs alone use this command in PowerShell or bash

    node run.cjs .. '[[0,120,80,40,60,80],[1,120,80,40,60,80]]'

Arguments in each row are new-mode flag, LCR crossover, surround crossover, L/R support HP, center support HP, surround support HP, and optional held-out point (1–5, zero for full fit). Default runs include five leave-one-out fits per mode and a uniform 40 Hz control. Re-run in a clean folder to exclude unrelated run outputs from results.csv.

## Inputs and controls

* five.json contains 5 × 7 deconvolved 400 ms impulse responses (48 kHz float32), magnitude and complex response samples, acoustic timing, and selected numeric settings. No original sweep recordings, microphone or interface IDs, room dimensions, file paths, logs, profile names, dates or account information. P1 is central, P2/P3 left/right and P4/P5 forward/back by roughly 30 cm.
* Five bed channels, two independent sub outputs (indices 3 and 8), summed ART + MIMO. Music applied to every group, 500 Hz correction limit, +6 dB boost cap. P1 weight 2, others 1. Fixed 120/80 Hz LR4. Upmix off.
* The script exposes calCore in the official headless test hook and replaces only the support HP selection with a per-channel lookup for the custom E run (40/60/80 Hz). Uniform 40/40/40 uses the same numerical HP as stock with the same input choices. No changes to the search objective, filters or MIMO solver.
* response.js is an external offline predictor using the rendered engine config, not the RoomCurve UI score. One main input at a time, complex sum of high-passed direct channel, both subs and all support sends, then weighted dB averaging. No independent LFE signal, master level, dynamic processing or post-calibration microphone verification. Predicted changes do not establish actual SPL, distortion or driver excursion.
* curves.csv gives absolute model values and target-relative errors for each channel. Shape is RMS deviation from target after subtracting each channel's constant offset, averaged across five channels, 25–250 Hz. Spread is mean weighted seat standard deviation. LR75_102 is pooled L/R RMS target error without offset removal. Lower is better. Reserve is DSP.headroomDb protective attenuation, not available physical headroom.
* Each held-out prediction fits only the four remaining points. When P1 is absent, all four have equal weight. Average held-out shape across folds. One room and five nearby points are not a population study.

## Baseline checks (dB)

| Measure | Legacy | New |
|---|---:|---:|
| E shape | 2.202 | 2.389 |
| E spread | 2.944 | 3.001 |
| E held-out shape | 4.826 | 4.566 |
| E L/R 75–102 | 3.714 | 5.431 |
| E reserve, upmix off | 2.5 | 2.5 |
| Uniform 40 shape | 2.625 | 2.479 |
| Uniform 40 L/R 75–102 | 3.795 | 5.851 |

The uniform control improves overall shape while the local L/R band worsens. The custom result should not be generalized to all stock setups.
