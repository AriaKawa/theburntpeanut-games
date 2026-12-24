/* Three-letter initials that may not be saved or shown on a scoreboard.
   Shared by Pac-nut and Pac-nut 3D. Initials are A–Z only, so look-alike
   digits and symbols can't get round this list. */
(() => {
  const blocked = new Set(`
    ASS AZZ ARS BCH BJS
    CHK CNT COC COK CUK CUM CUN
    DIC DIK DCK DYK
    FAG FAQ FGT FGG FAP FCK FCU FKU FKN FKR FUC FUK FUQ FUX
    GOK GUK HOE HOR HTL
    JAP JEW JIZ JZZ
    KKK KIK KYK KYS
    NAZ NGA NGR NGG NIG NIQ NIP NGU
    PIS PNS PSS
    RPE RTD
    SEX SHT SLT SLU SMD SPC SPK SUK
    TIT TTS TWT TRD TRN
    VAG WAP WOG WOP WPW WTF WHR XXX
  `.trim().split(/\s+/));
  const isBlocked = name => blocked.has(String(name || '').toUpperCase());
  window.InitialsFilter = { isBlocked, message: 'Pick different initials.' };
})();
