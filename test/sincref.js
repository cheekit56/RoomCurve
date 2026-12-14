// Il ricampionatore del motore di Windows (engine/Dsp.cs, SincResampler) ha la sua copia JavaScript in app/dsp.js:
// le prove usano quella, e controllano che i parametri siano gli stessi del C#.
'use strict';
const DSP = require('../app/dsp.js');
module.exports = { make: r => DSP.sincResampler(r), H: DSP.SR_H, PH: DSP.SR_PH };
