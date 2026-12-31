// The assistant of LazyRoom Lite. Everyday requests are understood here by their words, in English and Greek, at once and without any AI model.
// The sliders, and the words of the answer, are always decided here, so the answer matches what was really done.
// kind of change: [settings for the whole photo, settings inside a mask, English, Greek]
const KINDS = {
  brighter: [{ exposure: .4 }, { exposure: .6 }, 'brighter', 'πιο φωτεινό'],
  darker: [{ exposure: -.4 }, { exposure: -.6 }, 'darker', 'πιο σκούρο'],
  warmer: [{ temp: 20 }, { temp: 25 }, 'warmer', 'πιο ζεστό'],
  cooler: [{ temp: -20 }, { temp: -25 }, 'cooler', 'πιο ψυχρό'],
  'more contrast': [{ contrast: 20 }, { contrast: 25 }, 'stronger in contrast', 'με πιο έντονη αντίθεση'],
  'less contrast': [{ contrast: -20 }, { contrast: -25 }, 'softer in contrast', 'με πιο απαλή αντίθεση'],
  'more colour': [{ vibrance: 25, saturation: 5 }, { saturation: 25 }, 'more colourful', 'με πιο έντονα χρώματα'],
  'less colour': [{ saturation: -25 }, { saturation: -30 }, 'less colourful', 'με πιο ήπια χρώματα'],
  'black and white': [{ saturation: -100, contrast: 10 }, { saturation: -100 }, 'black and white', 'ασπρόμαυρο'],
  sharper: [{ sharpen: 30, clarity: 10 }, { sharpen: 30, clarity: 15 }, 'sharper', 'πιο καθαρό'],
  softer: [{ clarity: -25 }, { clarity: -30 }, 'softer', 'πιο απαλό'],
  blurrier: [{ bgBlur: 35 }, { blur: 35 }, 'blurrier', 'πιο θολό'],
  'less haze': [{ dehaze: 25 }, { dehaze: 30 }, 'less hazy', 'με λιγότερη ομίχλη'],
  'less noise': [{ noise: 40 }, null, 'less grainy', 'με λιγότερο κόκκο'],
  'calm bright parts': [{ highlights: -35, whites: -12 }, { highlights: -40 }, 'calmer in the brightest parts', 'με πιο ήπια τα πολύ φωτεινά σημεία'],
  'lift dark parts': [{ shadows: 30 }, { shadows: 35 }, 'lighter in the shadows', 'με πιο φωτεινές σκιές'],
  'darker edges': [{ vignette: -25 }, null, 'darker at the edges', 'με πιο σκούρες άκρες']
};
const AMOUNT = { little: .5, normal: 1, much: 1.8 };

// The buttons under the chat.
const READY = { 'Give me a good starting edit': 'starting edit', 'Make the subject stand out': 'stand out', 'Warm evening light': 'evening', 'Black and white': 'black and white', 'Crop it for Instagram': 'crop portrait' };
const preset = text => Object.hasOwn(READY, text) ? { type: 'edit', edits: [{ change: READY[text], place: 'whole photo', colour: 'all', amount: 'normal' }] } : null;

/* ---- understanding a request by its words ---- */
const plain = t => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ς/g, 'σ').replace(/[’‘´`]/g, "'").replace(/\s+/g, ' ').trim();
const WHERE = [['background', /\b(back ?ground|backdrop|behind( the \w+)?)\b|φοντο|υποβαθρο|πισω απο( \S+){1,2}/], ['dark areas', /\b(dark(er|est)?|shadow(y|ed)?) (areas?|parts?|spots?|bits?|places?)\b|(σκοτειν|σκουρ)\S* (σημει|μερ|περιοχ)\S*/], ['bright areas', /\b(bright(er|est)?|light(er|est)?) (areas?|parts?|spots?|bits?|places?)\b|(φωτειν|ανοιχτ)\S* (σημει|μερ|περιοχ)\S*/],
  ['top', /\b(top|sky|skies|upper|clouds?)\b|ουραν\S*|πανω|συννεφ\S*/], ['bottom', /\b(bottom|lower (part|half|third|side|area|edge)|ground|foreground|sand|floor)\b|κατω|εδαφ\S*|αμμο\S*/], ['left', /\bleft\b|αριστερ\S*/], ['right', /\bright\b|δεξι\S*/],
  ['subject', /\b(subject|birds?|herons?|animals?|dogs?|cats?|ducks?|gulls?|owls?|eagles?|swans?|robins?|foxe?s?|deer|horses?|persons?|people|m[ae]n|wom[ae]n|child|kids?|boy|girl|faces?)\b|πουλι\S*|πτην\S*|ζωο\S*|ερωδι\S*|γλαρο\S*|παπι\S*|κυκνο\S*|σκυλ\S*|γατ[αεοι]\S*|προσωπ\S*|ανθρωπ\S*|παιδι\S*|θεμα/]];
const HUES = [['red', /\breds?\b|\bredder\b|κοκκιν/], ['orange', /\boranges?\b|πορτοκαλι/], ['yellow', /\byellows?\b|κιτριν/], ['green', /\bgreen(s|er)?\b|πρασιν/], ['blue', /\bblue(s|r)?\b|μπλε|γαλαζ|γαλαν/], ['purple', /\b(purples?|violet)\b|μωβ|μοβ/]];
const SURE = [['less haze', /\b(haz[ey]|fog(gy)?|mist(y)?|dehaze)\b|ομιχλ|θολουρα|καταχνια/], ['less noise', /\b(grain(y)?|nois[ey])\b|κοκκο|θορυβο/], ['darker edges', /\bvignett|\b(dark\w*) (the )?(edges|corners)\b|βινιετ|ακρεσ|γωνιεσ/], ['black and white', /black (and|&|n) white|\bb ?& ?w\b|monochrome|gr[ae]y ?scale|ασπρομαυρ|μονοχρωμ/]];
const TOO = /\btoo\b|^πολυ (?!πιο)\S+$|\b(is|are|looks?|seems?|came out)( \w+)* (dark|bright|warm|cold|cool|yellow|orange|blue|green|red|purple)$|(ειναι|φαινεται|βγηκε)( \S+)* (σκοτειν|σκουρ|φωτειν|ζεστ|ψυχρ|κιτριν|κοκκιν|πρασιν|μπλε|πορτοκαλ)\S*$|υπερβολικ|(ειναι|εχει|φαινεται|βγηκε)( \S+)* πολυ (?!πιο)/, LESS = /\b(less|reduce|lower|decrease|not (so|as)|fewer|weaker|weaken|desaturate|mute[d]?|fade|take out|remove)\b|(?<!\p{L})(βγαλε|αφαιρεσε)(?!\p{L})|\b(tone|turn|bring|dial|take)( \S+)* down\b|λιγοτερ|μειωσ|χαμηλωσ|κατεβασ|ηπι/;
const WHITE = /\b(feathers?|plumage|snow|whites?|highlights?|clouds?|waves?|foam)\b|φτερ|χιονι|ασπρ|λευκ|αφρο/;
// "increase the exposure": a slider by its own name, up or down
const NAMED = [[/\bexposure\b|εκθεση/, 'brighter', 'darker'], [/\btemperature\b|θερμοκρασια/, 'warmer', 'cooler'], [/\bsaturation\b|\bvibrance\b|κορεσμο/, 'more colour', 'less colour'], [/\bcontrast\b|αντιθεση/, 'more contrast', 'less contrast'], [/\bclarity\b|\bsharpness\b|ευκρινεια/, 'sharper', 'softer'], [/\bbrightness\b|φωτεινοτητα/, 'brighter', 'darker'], [/\bshadows\b|σκιεσ/, 'lift dark parts', null], [/\bhighlights\b/, null, 'calm bright parts']];
const UP = /\b(increase|raise|boost|more|higher|add|turn( \S+)* up|up)\b|αυξησ|ανεβασ|περισσοτερ|δυναμωσ/, DOWN = /\b(decrease|reduce|lower|less|cut|turn( \S+)* down|bring( \S+)* down|down)\b|μειωσ|κατεβασ|χαμηλωσ|λιγοτερ/;
function changesIn(c, place) { // the changes in one part of a sentence, or null when something is not clear
  const has = r => r.test(c), out = [], too = has(TOO), down = too || has(LESS), put = (change, colour = 'all') => out.some(x => x.change === change) || out.push({ change, colour }), sure = SURE.filter(x => x[1].test(c));
  const few = c.match(/\b(?:not|isn't|aren't)(?: \w+)* (\w+) enough\b|(?<!\p{L})δεν(?: \S+)* αρκετα (\S+)/u); if (few) return changesIn('more ' + (few[1] || few[2]), place); // "not bright enough"
  if (has(/\b(not|isn't|aren't) (?!so|as)|\benough\b|(?<!\p{L})δεν(?!\p{L})/u)) return null;
  const named = NAMED.find(x => x[0].test(c)), up = has(UP), dn = has(DOWN); if (named && up !== dn) { const k = named[up ? 1 : 2]; if (k) return [{ change: k, colour: 'all' }]; }
  if (sure.length) { if (/\b(add|more|put)\b|προσθεσ|βαλε|περισσοτερ/.test(c) && /less/.test(sure[0][0])) return null; sure.forEach(x => put(x[0])); return out; }
  if (has(/\b(moody|dramatic)\b|ατμοσφαιρικ|(?<!\p{L})δραματικ(η|ο|οσ)(?!\p{L})/u)) return ['more contrast', ...(place ? [] : ['darker edges'])].map(change => ({ change, colour: 'all' }));
  if (has(/stand(s)? out|\bpops?\b(?<!colou?rs? pops?)|\b(the|a) star\b|draw attention|focus on|ξεχωρι|αναδειξ|τονισ/)) return [{ change: 'stand out', colour: 'all' }];
  if (has(/sunset|sunrise|golden hour|evening|ηλιοβασιλεμα|δειλινο|απογευματιν/)) return [{ change: 'evening', colour: 'all' }];
  if (has(/\bcrop|\bzoom in\b|\b(closer|close-up)\b|πιο κοντα|ζουμ|πανοραμ|\bsquare\b|\binstagram\b|1:1|4:5|16:9|κοψε|κοψιμο|τετραγων|καδραρ/)) return [{ change: has(/square|1:1|τετραγων/) ? 'crop square' : has(/\bwide\b|widescreen|16:9|landscape|panoram|πλατι|πανοραμ/) ? 'crop wide' : has(/portrait|instagram|4:5|vertical|ορθι|καθετ/) ? 'crop portrait' : 'crop closer', colour: 'all' }];
  const bright = has(/\b(bright(er|en|ens|ness)?|light(er|en)|lift|underexposed|(more|some|extra) light)\b|φωτειν|φωτισ|φωτεινοτερ|ανοιξε/), dark = has(/\b(dark(er|en|ens)?|dim(mer)?|overexposed)\b|σκουρ|σκοτειν/), warm = has(/\bwarm|ζεστ|θερμ/), cool = has(/\b(cool|cold|chill|winter|wintry)|δροσερ|χειμων|ψυχρ|κρυ[οαε]/), flat = has(/\bflat\b|επιπεδ/);
  if (has(/\b(blown( out)?|burn(t|ed)|clipped|glaring)\b|καμεν|\bhighlights?\b/) && !bright) put('calm bright parts');
  if (has(/\bshadows?\b|σκι(α|εσ|ων)(?!\p{L})/u) && !dark) put('lift dark parts');
  else if (bright && has(/\bunderexposed\b/)) put('brighter'); else if (dark && has(/\boverexposed\b/)) put('darker');
  else if (bright && dark) return null; else if (bright) put(down ? has(WHITE) ? 'calm bright parts' : 'darker' : 'brighter'); else if (dark) put(down ? 'brighter' : 'darker');
  if (warm && cool) return null; if (warm) put(down ? 'cooler' : 'warmer'); if (cool) put(down ? 'warmer' : 'cooler');
  if (has(/contrast|αντιθεσ|\bpunch/) || flat) put(down && !flat || has(/\b(soft(er)?|gentl\w+) contrast\b|απαλ\S* αντιθεσ/) ? 'less contrast' : 'more contrast');
  const hue = HUES.filter(x => x[1].test(c)); if (hue.length && !out.length) for (const [h] of hue) put(down ? 'less colour' : 'more colour', h);
  if (hue.length && out.length && !place) for (const x of out) if (/^(brighter|darker)$/.test(x.change)) x.colour = hue[0][0];
  if (!hue.length && !warm && !cool && has(/\b(colou?r(s|ful)?|vibran\w*|saturat\w*|vivid|dull|faded|washed out)\b|χρωμα|κορεσμ|ξεθωριασμ|μουντ|desaturate/)) put(down && !has(/\b(dull|faded|washed out)\b|ξεθωριασμ|μουντ/) || has(/desaturate|\bmuted?\b/) ? 'less colour' : 'more colour');
  if (has(/\b(is|looks?|it's|bit|too|very) blurry\b|\bout of focus\b|(ειναι|φαινεται|βγηκε)( \S+)* θολ/)) put('sharper'); else if (has(/\bblur|\bbokeh\b|\b(busy|messy|distracting|cluttered)\b|θολω|θολο|θολη/)) put(down && !has(/busy|messy|distracting|cluttered/) ? 'sharper' : 'blurrier');
  else if (has(/\bsharp|\bcrisp|\bclear(er)?\b|\bdetail|\bclarity\b|καθαρ|ευκριν|λεπτομερει/)) put(down ? 'softer' : 'sharper'); else if (has(/\bsoft(er|en)?\b|\bdreamy\b|απαλ|μαλακ/) && !out.length) put('softer');
  if (!out.length && place && has(/\b(stronger|intense|punchier)\b|εντον/)) put(down ? 'less contrast' : 'more contrast');
  return out;
}
function read(text) { // gives {type, edits}, or null when it is not clear
  const t = plain(text).replace(/[.!]+$/, ''), edit = (change, place = 'whole photo', amount = 'normal') => ({ type: 'edit', edits: [{ change, place, colour: 'all', amount }] }); if (!t) return null;
  const asks = /^(what|how|why|where|when|which|who|does|do|is|are|explain|τι|πωσ|γιατι|που|ποι\S+|εξηγησε)(?!\p{L})/u.test(t) && !/^(is|are|what) .*\btoo\b|^(how|what) about|^τι λεσ/.test(t); if (asks) return { type: 'question', edits: [] };
  if (/\b(undo|revert|go back|take (it|that) back)\b|αναιρ|ξεκανε|γυρ(να|ισε)( \S+)? πισω/.test(t) || /\b(remove|delete)\b.*\b(change|edit)\b|(βγαλε|σβησε).* αλλαγη/.test(t)) return edit('undo the last change');
  if (/^((even|a (bit|little|lot)|some|much|slightly) )?(more|stronger)( please)?$|^(και |κι )?(λιγο |ακομ[αη] )*(ακομ[αη]|περισσοτερο|πιο (πολυ|εντονο))$/.test(t)) return edit('more of the last change');
  if (/^((even|a (bit|little|lot)|much|slightly) )?(less|weaker|softer)( please)?$|^(that's |it's |thats |its )?(way )?too (much|strong)\b(?! \w)|\btone (it|that|this) down\b|^(λιγο )?(λιγοτερο( εντονο)?|πιο (λιγο|ηπια|απαλα))$|^(ειναι )?(παρα )?πολυ( εντονο)?$/.test(t)) return edit('less of the last change');
  if (/\b(remove|erase|delete|get rid|take out|clone|clean up)\b|αφαιρεσ|σβησε|βγαλε|διωξε/.test(t) && !SURE.some(x => x[1].test(t)) && !/\b(colou?r|contrast)\b|χρωμα/.test(t) && !HUES.some(h => new RegExp('(some|bit|the|little|of|το|λιγο)( the)? (' + h[1].source + ')\\S*$').test(t))) return { type: 'remove object', edits: [] };
  if (/\b(enlarge|upscal\w*|bigger|larger|resolution|megapixels?|[24] ?x)\b|μεγαλωσ|μεγεθυν|μεγαλυτερ|αναλυση/.test(t)) return { type: 'enlarge photo', edits: [] };
  if (/\b(don't|do not|without|except|but not|instead)\b|(?<!\p{L})(μη|μην|χωρισ|εκτοσ)(?!\p{L})/u.test(t)) return null;
  const edits = []; let last = '', lost = false;
  for (const c0 of t.split(/\s*(?:,|;|\.|\band then\b|\bthen\b|\band\b(?! white)|\bbut\b|(?<!\p{L})(?:και|κι|αλλα|μετα)(?!\p{L}))\s*/u).filter(Boolean)) {
    if (/^(please|thanks?|thank you|keep\b.*|παρακαλω|ευχαριστω|κρατα.*)$/.test(c0)) continue; const own = WHERE.find(x => x[1].test(c0)), c = own ? c0.replace(own[1], ' ') : c0, whole = /\b(photo|picture|image|whole|everything|overall|all)\b|φωτογραφια|εικονα|ολοκληρ|(?<!\p{L})ολ[οηα](?!\p{L})/u.test(c0);
    const place = own ? own[0] : whole ? '' : last, l = changesIn(c + (own?.[0] === 'top' && /cloud|συννεφ/.test(c0) ? ' clouds' : ''), place); if (!l) return null; if (own) last = place;
    if (!l.length) { if (!own) lost ||= c0.length > 2 && !/^(\S+ )?(make|the|it|a bit|a little|please|κανε|λιγο|το|την)( it| the| to| a bit| a little)*$/.test(c0); continue; } // a part with only a place belongs to the next one
    const amount = TOO.test(c0) ? 'normal' : /\b(a (bit|little|touch|tad)|slight(ly)?|bit|little|somewhat|subtl\w*|gently)\b|(?<!\p{L})(λιγο|λιγακι|ελαφρ\S*|ελαχιστα)(?!\p{L})/u.test(c0) ? 'little' : /\b(much|a lot|lots|very|way|really|heavily|dramatic\w*|completely)\b|(?<!\p{L})(πολυ|παρα|τελειωσ|δραματικα)(?!\p{L})/u.test(c0) ? 'much' : 'normal';
    for (const x of l) { const e = { ...x, amount, place: x.change === 'blurrier' && !place ? 'background' : place || 'whole photo' }; if (!edits.some(y => y.change === e.change && y.place === e.place && y.colour === e.colour)) edits.push(e); } // said twice is still one change
  }
  if (edits.length) return lost ? null : { type: 'edit', edits };
  return /\b(starting|auto(matic)?|fix|improve|enhance|better|nicer?|good|great|amazing|professional|beautiful|magic)\b|βελτιωσ|αρχικη|ομορφ|φτιαξε|διορθωσε|καλυτερ|αυτοματ|επαγγελματικ|ζωη|τελει[αο]/.test(t) && !lost0(t) ? edit('starting edit') : null;
}
const lost0 = t => WHERE.some(x => x[1].test(t) && x[0] !== 'subject'); // "fix the sky" is not a starting edit
/* ---- questions: short true answers, no model ---- */
const HELP = [
  [/dehaze|\bhaz[ey]\b|ομιχλ/, 'Dehaze removes the grey veil of mist or haze: colours and contrast come back. Below 0 it adds a soft haze.', 'Το Dehaze αφαιρεί το γκρίζο πέπλο της ομίχλης: επιστρέφουν τα χρώματα και η αντίθεση. Κάτω από το 0 προσθέτει απαλή ομίχλη.'],
  [/clarity|καθαροτητα/, 'Clarity makes textures such as feathers and bark stand out more. Below 0 the photo gets softer.', 'Το Clarity τονίζει τις υφές, όπως φτερά και κορμούς. Κάτω από το 0 η φωτογραφία γίνεται πιο απαλή.'],
  [/vignett|βινιετ/, 'Vignette darkens the edges, so the eye goes to the middle. Above 0 it lightens them.', 'Το Vignette σκουραίνει τις άκρες, ώστε το μάτι να πηγαίνει στο κέντρο. Πάνω από το 0 τις φωτίζει.'],
  [/exposure|εκθεση/, 'Exposure makes the whole photo lighter or darker, like letting in more or less light.', 'Το Exposure κάνει όλη τη φωτογραφία πιο φωτεινή ή πιο σκούρα.'],
  [/highlights?/, 'Highlights changes only the bright parts. Lower it when feathers or snow are too white.', 'Το Highlights αλλάζει μόνο τα φωτεινά μέρη. Χαμηλώστε το όταν τα φτερά ή το χιόνι είναι πολύ λευκά.'],
  [/shadows?|σκι(α|εσ)/, 'Shadows changes only the dark parts. Raise it to see more in them.', 'Το Shadows αλλάζει μόνο τα σκούρα μέρη. Ανεβάστε το για να φανούν περισσότερα.'],
  [/whites?|blacks?/, 'Whites and Blacks move the very brightest and the very darkest points of the photo.', 'Τα Whites και Blacks μετακινούν τα πιο φωτεινά και τα πιο σκούρα σημεία της φωτογραφίας.'],
  [/contrast|αντιθεσ/, 'Contrast makes light parts lighter and dark parts darker, or the other way round below 0.', 'Το Contrast κάνει τα φωτεινά πιο φωτεινά και τα σκούρα πιο σκούρα, ή το αντίθετο κάτω από το 0.'],
  [/vibrance|saturation|κορεσμ|χρωμα/, 'Saturation strengthens all colours. Vibrance mostly strengthens the weak ones, so it looks more natural.', 'Το Saturation δυναμώνει όλα τα χρώματα. Το Vibrance κυρίως τα αδύναμα, γι’ αυτό δείχνει πιο φυσικό.'],
  [/temperature|\btint\b|warm|θερμοκρασ/, 'Temperature makes the photo warmer (yellow) or cooler (blue). Tint moves it between green and pink.', 'Το Temperature κάνει τη φωτογραφία πιο ζεστή (κίτρινη) ή πιο ψυχρή (μπλε). Το Tint την πηγαίνει προς το πράσινο ή το ροζ.'],
  [/upscal|bigger|larger|resolution|αναλυση|μεγαλωσ/, 'AI upscaling saves a photo 2 or 4 times larger. It is at the bottom of the sliders.', 'Το AI upscaling αποθηκεύει τη φωτογραφία 2 ή 4 φορές μεγαλύτερη. Βρίσκεται κάτω κάτω στα ρυθμιστικά.'],
  [/sharp|nois[ey]|grain|θορυβ|κοκκο/, 'Sharpening makes fine detail crisper. Noise reduction smooths grain, but also a little detail.', 'Το Sharpening κάνει τις λεπτομέρειες πιο καθαρές. Το Noise reduction μειώνει τον κόκκο, αλλά και λίγη λεπτομέρεια.'],
  [/\bmasks?\b|brush|μασκ/, 'A mask changes one part of the photo only. Open Masks, pick one, then use its sliders.', 'Η μάσκα αλλάζει μόνο ένα μέρος της φωτογραφίας. Ανοίξτε το Masks, διαλέξτε μία και χρησιμοποιήστε τα ρυθμιστικά της.'],
  [/\bsav(e|ing)\b|export|jpe?g|\bformat|αποθηκευ|μορφη/, 'Choose the file type at the top right (JPEG, PNG, WebP or TIFF), then press Save. Your original file is never changed.', 'Διαλέξτε τύπο αρχείου πάνω δεξιά (JPEG, PNG, WebP ή TIFF) και πατήστε Save. Το αρχικό αρχείο δεν αλλάζει ποτέ.'],
  [/compare|before|original|συγκρι|πριν|αρχικη/, 'Press Compare and drag the line: the original is on the left, your edit on the right.', 'Πατήστε Compare και σύρετε τη γραμμή: αριστερά η αρχική, δεξιά η επεξεργασμένη.'],
  [/undo|go back|αναιρ|πισω/, 'The arrows at the top left go back and forward through your changes.', 'Τα βέλη πάνω αριστερά πηγαίνουν πίσω και μπροστά στις αλλαγές σας.'],
  [/crop|straight|κοψ/, 'Open Crop to choose a shape, then drag the photo to move it. Straighten turns it.', 'Ανοίξτε το Crop, διαλέξτε σχήμα και σύρετε τη φωτογραφία. Το Straighten την ισιώνει.'],
  [/\bopen\b|\braw\b|ανοιγ|ανοιξ/, 'Press Open photo, or drop a file on the window. JPEG, PNG, WebP and most camera RAW files work.', 'Πατήστε Open photo ή σύρετε ένα αρχείο στο παράθυρο. Ανοίγουν JPEG, PNG, WebP και τα περισσότερα αρχεία RAW.']];
const answer = text => { const h = HELP.find(x => x[0].test(plain(text))), el = /\p{Script=Greek}/u.test(text); return h ? h[el ? 2 : 1] : el ? 'Μπορώ να εξηγήσω τα ρυθμιστικά, για παράδειγμα «τι κάνει το Clarity;», ή να αλλάξω τη φωτογραφία, για παράδειγμα «λίγο πιο ζεστό».' : 'I can explain the sliders, for example “what does Clarity do?”, or change the photo, for example “a little warmer”.'; };

const round = (k, v) => /xposure/.test(k) ? Math.round(v * 20) / 20 : Math.round(v);
// a starting edit, from how light, flat and colourful the photo is (all from 0 to 1)
function starting(s) {
  const e = { sharpen: 25, vibrance: Math.round(Math.max(0, 18 - s.colour * 40)) + 4 }, near = (v, a, b) => Math.min(b, Math.max(a, v));
  if (Math.abs(.45 - s.middle) > .05) e.exposure = round('exposure', near((.45 - s.middle) * 2, -.5, .6) * (s.high > .97 && s.middle < .45 ? .5 : 1));
  if (s.high > .93) { e.highlights = -Math.round(near((s.high - .9) * 300, 10, 32)); e.whites = -8; } else e.whites = Math.round(near((.95 - s.high) * 120, 0, 25));
  if (s.low > .06) e.blacks = -Math.round(near(s.low * 150, 5, 30)); else e.shadows = Math.round(near((.4 - s.middle) * 70, 6, 25));
  if (s.high - s.low < .7) e.contrast = Math.round(near((.8 - s.high + s.low) * 40, 5, 18)); return e;
}
const TEXT = {
  en: { whole: 'the photo', top: 'the top of the photo', bottom: 'the bottom of the photo', left: 'the left side', right: 'the right side', 'bright areas': 'the bright areas', 'dark areas': 'the dark areas', subject: 'the subject', background: 'the background', and: ' and ', made: (a, b) => `I made ${a} ${b}.`,
    colour: { red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', blue: 'blue', purple: 'purple' }, more: c => `strengthened the ${c}`, less: c => `toned down the ${c}`, lighter: c => `made the ${c} brighter`, darker: c => `made the ${c} darker`, did: l => `I ${l}.`,
    'starting edit': 'Here is a starting edit, based on the light in the photo.', 'stand out': 'I calmed the background and lifted the subject a little.', evening: 'I gave the photo a warm evening light.', crop: { 1: 'I cropped it square.', .8: 'I cropped it to 4:5, the portrait shape for Instagram.', 1.7778: 'I cropped it wide, 16:9.' },
    same: 'That is already as far as it goes, so nothing changed.', lost: 'I could not find a clear subject in this photo, so nothing changed. Try a brush mask instead.', oval: 'I found no clear subject, so I used an oval in the middle. You can move it under Subject and background.',
    closer: 'I cropped closer.', undo: 'I took back the last change.', again: 'I made the last change stronger.', less1: 'I made the last change weaker.', nothing: 'There is no earlier change of mine to adjust.', 'remove object': 'I cannot remove things from a photo. You can crop them out, or darken them with a brush mask.', 'enlarge photo': 'Choose 2× or 4× under “AI upscaling” at the bottom of the sliders, then save.', unclear: 'I did not understand that. Try something like “darken the sky”, “a little warmer” or “less green”.' },
  el: { whole: 'τη φωτογραφία', top: 'το πάνω μέρος', bottom: 'το κάτω μέρος', left: 'την αριστερή πλευρά', right: 'τη δεξιά πλευρά', 'bright areas': 'τα φωτεινά σημεία', 'dark areas': 'τα σκοτεινά σημεία', subject: 'το θέμα', background: 'το φόντο', and: ' και ', made: (a, b) => `Άλλαξα ${a}: ${b}.`,
    colour: { red: 'κόκκινο', orange: 'πορτοκαλί', yellow: 'κίτρινο', green: 'πράσινο', blue: 'μπλε', purple: 'μωβ' }, more: c => `δυνάμωσα το ${c}`, less: c => `μείωσα το ${c}`, lighter: c => `φώτισα το ${c}`, darker: c => `σκούρυνα το ${c}`, did: l => l[0].toUpperCase() + l.slice(1) + '.',
    'starting edit': 'Έκανα μια αρχική επεξεργασία, με βάση το φως της φωτογραφίας.', 'stand out': 'Ηρέμησα το φόντο και τόνισα λίγο το θέμα.', evening: 'Έδωσα στη φωτογραφία ζεστό απογευματινό φως.', crop: { 1: 'Την έκοψα τετράγωνη.', .8: 'Την έκοψα σε 4:5, το όρθιο σχήμα του Instagram.', 1.7778: 'Την έκοψα πλατιά, 16:9.' },
    same: 'Είναι ήδη στο όριο, οπότε δεν άλλαξε τίποτα.', lost: 'Δεν βρήκα καθαρό θέμα στη φωτογραφία, οπότε δεν άλλαξε τίποτα. Δοκιμάστε μια μάσκα με το Brush.', oval: 'Δεν βρήκα καθαρό θέμα, οπότε χρησιμοποίησα ένα οβάλ στη μέση. Μετακινείται από το Subject and background.',
    closer: 'Έκοψα πιο κοντά.', undo: 'Αναίρεσα την τελευταία αλλαγή.', again: 'Έκανα πιο έντονη την τελευταία αλλαγή.', less1: 'Έκανα πιο ήπια την τελευταία αλλαγή.', nothing: 'Δεν υπάρχει προηγούμενη δική μου αλλαγή για να προσαρμόσω.', 'remove object': 'Δεν μπορώ να αφαιρέσω πράγματα από μια φωτογραφία. Μπορείτε να τα κόψετε με το Crop ή να τα σκουρύνετε με μια μάσκα.', 'enlarge photo': 'Διαλέξτε 2× ή 4× στο «AI upscaling», κάτω κάτω στα ρυθμιστικά, και μετά αποθηκεύστε.', unclear: 'Δεν το κατάλαβα. Δοκιμάστε κάτι σαν «σκούρυνε τον ουρανό» ή «λίγο πιο ζεστό».' }
};
const understand = text => preset(text) || read(text) || { type: 'unclear', edits: [] };
/* want: what was understood. now: the sliders. masks: the masks there are ({where, ...settings}). last: my previous change ({s: [{setting, from, value}], m: [{where, from, to}]}). stats: the light in the photo.
   Gives {reply, changes, masks, cut, centre}, with the final value of each slider, and "did", to be remembered as the next "last". */
function decide(want, { text, now, masks = [], last, stats }) {
  const t = TEXT[/\p{Script=Greek}/u.test(text) ? 'el' : 'en'], none = reply => ({ reply, changes: {}, masks: [], cut: false });
  if (want.type === 'question') return none(answer(text)); if (want.type !== 'edit') return none(t[want.type] || t.unclear); if (!want.edits.length) return none(t.unclear);
  const ch = {}, inMask = {}, said = {}, colours = [], own = []; let cut = false, centre = false, did = null; const add = (set, m) => { for (const k in set) ch[k] = round(k, (ch[k] ?? now[k] ?? 0) + set[k] * m); };
  for (const { change, colour, amount, place = 'whole photo' } of want.edits) {
    const m = AMOUNT[amount] || 1, whole = place === 'whole photo', say = k => (said[whole || !k[1] ? 'whole' : place] ||= []).push(t === TEXT.el ? k[3] : k[2]);
    if (/last change$/.test(change)) { if (!last) return none(t.nothing); const f = change[0] === 'u' ? 0 : change[0] === 'm' ? 1.5 : .5;
      for (const d of last.s) ch[d.setting] = /^(crop|area)/.test(d.setting) ? f ? d.value : d.from : round(d.setting, d.from + (d.value - d.from) * f);
      for (const q of last.m) { const M = inMask[q.where] = {}; for (const k of new Set([...Object.keys(q.from), ...Object.keys(q.to)])) { const a = q.from[k] || 0; M[k] = round(k, a + ((q.to[k] || 0) - a) * f); } }
      did = f ? { op: 'swap', s: last.s.map(d => ({ ...d, value: ch[d.setting] })), m: last.m.map(q => ({ ...q, to: inMask[q.where] })) } : { op: 'pop' }; own.push(f ? f > 1 ? t.again : t.less1 : t.undo); continue; }
    if (change === 'starting edit') { Object.assign(ch, starting(stats)); own.push(t[change]); continue; }
    if (change === 'stand out') { Object.assign(ch, { bgExposure: round('exposure', -.35 * m), bgSaturation: Math.round(-15 * m), bgBlur: Math.round(25 * m), subjExposure: round('exposure', .2 * m), subjClarity: Math.round(12 * m) }); cut = true; own.push(t[change]); continue; }
    if (change === 'evening') { add({ temp: 28, tint: 6, highlights: -20, shadows: 12, vibrance: 12, vignette: -12 }, m); own.push(t[change]); continue; }
    if (change === 'crop closer') { ch.cropSize = Math.max(25, Math.round((ch.cropSize ?? now.cropSize ?? 100) * .75)); ch.cropX = now.cropX ?? 50; ch.cropY = now.cropY ?? 50; centre = true; own.push(t.closer); continue; }
    if (/^crop/.test(change)) { const r = { 'crop square': 1, 'crop portrait': .8, 'crop wide': 1.7778 }[change]; Object.assign(ch, { cropRatio: r, cropSize: 100, cropX: 50, cropY: 50 }); centre = true; own.push(t.crop[r]); continue; }
    const k = KINDS[change]; if (!k) continue;
    if (colour !== 'all' && /colour$|^brighter|^darker/.test(change)) { const C = colour[0].toUpperCase() + colour.slice(1), up = /^(more|brighter)/.test(change); add({ [(/colour$/.test(change) ? 'sat' : 'lum') + C]: up ? 30 : -30 }, m); colours.push(t[/colour$/.test(change) ? up ? 'more' : 'less' : up ? 'lighter' : 'darker'](t.colour[colour])); continue; }
    if (whole || !k[1]) { if (change === 'blurrier') cut = true; if (change === 'black and white') { ch.saturation = -100; add({ contrast: 10 }, 1); } else add(k[0], m); say(k); continue; }
    const old = masks.find(x => x.where === place) || {}, M = inMask[place] ||= {}; for (const s in k[1]) M[s] = s === 'saturation' && change === 'black and white' ? -100 : round(s, (M[s] ?? old[s] ?? 0) + k[1][s] * m); say(k);
  }
  const reply = [...own, ...Object.entries(said).map(([p, l]) => t.made(t[p], l.join(t.and))), ...(colours.length ? [t.did(colours.join(t.and))] : [])].join(' ') || t.unclear;
  const old = where => { const { where: _, ...a } = masks.find(x => x.where === where) || {}; return a; };
  did ||= { op: 'push', s: Object.entries(ch).map(([setting, value]) => ({ setting, from: now[setting] ?? 0, value })), m: Object.entries(inMask).map(([where, a]) => ({ where, from: old(where), to: { ...old(where), ...a } })) };
  return { reply, changes: ch, masks: Object.entries(inMask).map(([where, a]) => ({ where, a })), cut, centre, did, same: t.same, lost: t.lost, oval: t.oval };
}
module.exports = { understand, decide };
