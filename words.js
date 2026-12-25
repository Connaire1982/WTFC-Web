// Language filter for the names people type in Play It. The word lists are stored in ROT13 so they aren't readable here.
// ANYWHERE is matched inside longer words; WHOLE only as a word on its own, so names like Hunter, Dickson and Hancock are fine.
// It catches the obvious, not everything: check a picture before resharing it from a club account.
(() => {
const rot = s => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const ANYWHERE = rot('shpx phag fuvg jnax obyybpx onfgneq gjng avttre avttn snttbg juber fyhg ovgpu qvpxurnq nefrubyr nffubyr ergneq chffl fcnfgvp sravna uvgyre cnrqb zbgureshpx').split(' ');
const WHOLE = new Set(rot('cevpx cevpxf pbpx pbpxf qvpx qvpxf gvgf nefr nefrf nff phz encr encvfg encvfgf cnxv cnxvf puvax pbba pbbaf fcvp fcvpf tlccb tlccbf cvxrl cvxrlf xanpxre xanpxref sntf snt abapr abaprf crqb crqbf anmv anmvf uha uhaf gnvt gnvtf xnso sgc en ven cven vayn his hqn hss yis vfvf xxx').split(' '));
const FINE = /scunthorpe|shittu|matsushita|shiitake|shitake/g;
const swap = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' };
window.WTFCrude = text => {
  const words = String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s\b/g, '').replace(/['’]/g, '').replace(FINE, ' ').split(/[^a-z0-9@$!|]+/).filter(Boolean);
  const all = []; let run = '';
  for (const w of [...words, '']) { if (w.length === 1) { run += w; continue; } if (run.length > 1) all.push(run); run = ''; if (w) all.push(w); } // f.u.n -> fun
  return all.some(w => {
    const plain = w.replace(/[^a-z]/g, ''), l = w.replace(/!+$/, '').replace(/[^a-z]/g, c => swap[c] || ''), once = l.replace(/(.)\1+/g, '$1');
    return WHOLE.has(plain) || WHOLE.has(l) || ANYWHERE.some(b => plain.includes(b) || l.includes(b) || (!/(.)\1/.test(b) && once.includes(b)));
  });
};
})();
