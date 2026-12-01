import type { TopicDefinition } from '@dead-air/shared';

/**
 * Topic lexicon for the deterministic classifier (PRD §11.4). SERVER ONLY.
 * Patterns are JS regex sources matched case-insensitively against NFKC-normalised, lowercased
 * text in which "9.17", "nine seventeen" and "917" have already become "9:17".
 * Topics are global; clue and disclosure rules decide which character a topic matters for.
 * Patterns aim at intent, not exact phrasing, so several paraphrases land on the same topic.
 */

const SILAS = '(?:he|him|his|silas|mr\\.? vane|the victim|your father|the old man)';

export const topics: TopicDefinition[] = [
  // ── Soren ──────────────────────────────────────────────────────────────────
  {
    id: 'death_time',
    patterns: [
      `\\bwhen (?:did|was|could) ${SILAS}\\b.*\\b(?:die|died|pass(?: away)?|killed|murdered|dead)\\b`,
      `\\bwhat time (?:did|was) ${SILAS}\\b.*\\b(?:die|pass|killed|murdered|dead)\\b`,
      '\\btime of (?:his )?death\\b',
      `\\bhow long (?:had|has|was|ago) ${SILAS}\\b.*\\b(?:dead|died|gone)\\b`,
      '\\bhow long (?:had|has) (?:the body|he) been\\b',
      '\\b(?:death|died|killed|dead)\\b.*\\b(?:window|estimate|range|timeline|timing)\\b',
      '\\b(?:estimate|estimated|pin down|narrow down)\\b.*\\b(?:death|died|killed)\\b',
      '\\bwhen exactly\\b.*\\b(?:die|died|death|killed)\\b',
    ],
  },
  {
    id: 'body_condition',
    patterns: [
      "\\b(?:the|his|silas'?s?) (?:body|corpse|remains)\\b",
      '\\b(?:describe|examine[ds]?|examination|inspect(?:ed)?|look(?:ed)? at|state of|condition of)\\b.*\\b(?:the body|the corpse|his body|him|silas)\\b',
      '\\b(?:rigor|lividity|body temperature|post[- ]?mortem|autopsy)\\b',
      '\\b(?:injur(?:y|ies)|wounds?|cause of death|how did (?:he|silas) die)\\b',
      '\\bwhat did you (?:see|find|observe|notice) (?:on (?:the body|him)|in the echo room|when (?:you|they) (?:found|reached|examined|opened))\\b',
      '\\bwhen (?:you|they|we) found (?:him|silas|the body)\\b',
    ],
  },
  {
    id: 'medical_state',
    patterns: [
      "\\b(?:his|silas'?s?) (?:health|condition|illness|heart|medication|medicine|diagnosis|prognosis|treatment)\\b",
      `\\b(?:was|is) ${SILAS} (?:ill|sick|unwell|dying|frail|in pain)\\b`,
      '\\bmedical (?:state|condition|history|issue|issues|problem|problems)\\b',
      '\\b(?:illness|disease|diagnos\\w*|prognosis|medication|terminal)\\b',
      '\\bhow (?:healthy|sick|ill) was\\b',
    ],
  },
  {
    id: 'medical_records',
    patterns: [
      '\\bmedical (?:records?|reports?|files?|notes?|charts?|paperwork|documents?)\\b',
      '\\b(?:patient|clinical) (?:records?|files?|notes?|reports?|charts?)\\b',
      '\\b(?:falsif\\w*|alter(?:ed)?|doctor(?:ed)?|fak(?:e|ed)|forg\\w*|chang(?:e|ed)|fudg\\w*|cover(?:ed)? up) (?:a |the |his |that |one |any )?(?:medical )?(?:report|record|chart|file|diagnosis|result)s?\\b',
      '\\b(?:report|record|chart|diagnosis)s? (?:was|were) (?:falsified|altered|changed|wrong|faked)\\b',
      '\\b(?:misdiagnos\\w*|diagnostic error|malpractice)\\b',
      '\\b(?:your|his) (?:notes|paperwork|reports?|records?)\\b.*\\b(?:medical|health|condition|diagnos\\w*)\\b',
    ],
  },
  {
    id: '917_message',
    patterns: [
      '\\b9:17\\b',
      '\\b(?:the|that|his) (?:broadcast|announcement|speaker message|message on the speakers|voice on the speakers)\\b',
      '\\b(?:heard|hearing|hear) (?:him|silas|his voice)\\b',
      '\\bproof (?:of life|(?:that )?he was alive)\\b',
      `\\b(?:was|is) ${SILAS} (?:still )?alive\\b`,
      '\\b(?:not yet|still listening|leave me alone)\\b',
      '\\b(?:through|over|on) the (?:house )?speakers?\\b',
    ],
  },

  // ── Celia ──────────────────────────────────────────────────────────────────
  {
    id: 'broadcast_audio',
    patterns: [
      '\\b(?:message|broadcast|voice|audio|recording) (?:sound|sounded|seem|seemed|feel|felt) (?:live|real|natural|recorded|pre-?recorded|canned|off|strange|odd|wrong|fake)\\b',
      '\\bsound(?:ed)? (?:live|real|natural|recorded|pre-?recorded|canned|fake)\\b',
      "\\b(?:was|is|wasn't|isn't) (?:it|that|the message|the broadcast|his voice) (?:really )?(?:live|real|recorded|pre-?recorded|a recording)\\b",
      '\\b(?:pre-?recorded|playback|played back|replay(?:ed)?|real[- ]time|live (?:voice|broadcast|feed))\\b',
      '\\bhow did (?:it|that|the message|the broadcast|his voice) sound\\b',
      '\\bthe (?:audio|sound) (?:of|on|in|from) (?:the )?(?:message|broadcast|speakers?|voice)\\b',
      '\\bwhat did you hear (?:at 9:17|over the speakers|on the speakers|in the (?:message|broadcast)|when (?:the|his) (?:message|broadcast|voice))\\b',
      '\\bwhat did (?:it|the message|the broadcast|his voice) sound like\\b',
      '\\b(?:message|broadcast|voice)\\b.*\\b(?:live|pre-?recorded|a recording|on a timer)\\b',
    ],
  },
  {
    id: 'sound_anomaly',
    patterns: [
      '\\b(?:anomal\\w*|glitch\\w*|artefact\\w*|artifact\\w*|crackl\\w*|static|hiss\\w*)\\b',
      '\\b(?:hum|humming|hums|double[- ]click|clicks?|clicking|buzz\\w*)\\b',
      '\\b(?:anything|something) (?:odd|strange|unusual|wrong|off|weird) (?:about|in|with) (?:the )?(?:sound|audio|message|broadcast|voice|recording)\\b',
      '\\b(?:background|ambient) (?:noise|sound|hum)\\b',
      '\\b(?:edited|spliced|doctored|stitched|looped|edit|splice)\\b',
      '\\bnot (?:really )?live\\b',
    ],
  },
  {
    id: 'recorder',
    patterns: [
      '\\brecorders?\\b',
      '\\b(?:dictaphone|voice memo|audio device|recording device)\\b',
      "\\bwhat(?:'s| is) in your (?:pocket|hand|coat|bag)\\b",
      '\\b(?:your|the) (?:snippet|clip|audio file|tape)\\b',
      '\\bplay (?:it|that|me|the clip|the snippet|it back)\\b',
    ],
  },
  {
    id: 'recording',
    patterns: [
      '\\b(?:did|were|have) you (?:been )?(?:secretly |covertly |quietly )?record(?:ing|ed)?\\b',
      '\\bwhat (?:else )?(?:did|have) you record(?:ed)?\\b',
      '\\b(?:secret(?:ly)?|covert(?:ly)?|hidden) (?:record\\w*|tap(?:e|ing))\\b',
      '\\byour recordings?\\b',
      '\\brecord(?:ed|ing)? (?:us|people|me|conversations?|the guests|the evening|everyone|tonight|silas)\\b',
      '\\btap(?:ed|ing) (?:us|people|conversations?|the guests)\\b',
    ],
  },
  {
    id: 'collection_irregularities',
    patterns: [
      '\\b(?:collection|archive|catalog(?:ue)?|holdings)\\b.*\\b(?:irregular\\w*|suspicious|fakes?|forg\\w*|missing|swap\\w*|replac\\w*|rumou?rs?|copies)\\b',
      '\\birregularit\\w*\\b',
      '\\byour (?:source|sources|informant|tip|tip-off)\\b',
      '\\b(?:informant|tip-off|anonymous tip)\\b',
      '\\b(?:authenticity|provenance) of (?:the )?(?:collection|recordings|tapes|masters|archive)\\b',
      '\\b(?:counterfeit|forged|fake) (?:tapes?|recordings?|masters?|copies)\\b',
      '\\b(?:rumou?rs?|whispers?) (?:about|around|in) (?:the )?(?:archive|collection|recordings)\\b',
    ],
  },

  // ── Jonah ──────────────────────────────────────────────────────────────────
  {
    id: 'access_log',
    patterns: [
      '\\baccess (?:logs?|records?|data|events?|history|export|report|list|control)\\b',
      '\\b(?:badge|key ?cards?|keycards?|credentials?|swipes?|fobs?)\\b',
      '\\b(?:door|entry|lock|entrance) (?:logs?|records?|data|system|history)\\b',
      '\\bwho (?:swiped|badged|logged|scanned) (?:in|into|through)\\b',
      '\\blog(?:s|ged)? (?:show|say|record)\\b',
    ],
  },
  {
    id: 'echo_room_access',
    patterns: [
      '\\bwho (?:went|got|was|came|entered|walked|goes|could get|could go|had access|has access|else went|else had access)\\b.*\\b(?:echo room|listening room|in there)\\b',
      '\\b(?:enter|entered|entering|go into|went into|get into|got into|access|accessed|open(?:ed)?)\\b.*\\b(?:echo room|listening room)\\b',
      '\\b(?:echo room|listening room)\\b.*\\b(?:access|entr(?:y|ies|ance)|who|visitors?|anyone)\\b',
      '\\bwho (?:had|has|holds|else had) (?:access|a key|keys|clearance|a badge)\\b.*\\b(?:echo room|listening room|in there|that door)\\b',
      '\\b(?:anyone|anybody|someone|somebody) (?:go|went|enter|entered|get|got|come|came) (?:in|inside|into) (?:the )?(?:echo room|listening room|there)\\b',
    ],
  },
  {
    id: 'camera_outage',
    patterns: [
      '\\bcameras?\\b',
      '\\b(?:cctv|footage|video|surveillance|monitors?|security feed|camera feed|feeds?)\\b',
      '\\b(?:outage|blackout|went dark|go dark|gone dark|dead feed|power cut|power failure)\\b',
      '\\bwhy (?:is|was) there no (?:video|footage|recording|picture)\\b',
    ],
  },
  {
    id: 'security_records',
    patterns: [
      '\\bsecurity (?:logs?|records?|system|data|reports?|irregularit\\w*|export|database)\\b',
      '\\b(?:check|pull|show|see|read) (?:me )?(?:the |your )?(?:logs?|records?)\\b',
      '\\bwhat do (?:the|your) (?:logs?|records?) (?:show|say)\\b',
      '\\b(?:irregularit\\w*|discrepanc\\w*) in (?:the |your )?(?:logs?|records?)\\b',
      '\\b(?:logs?|records?) (?:from|for) tonight\\b',
    ],
  },

  // ── Evelyn ─────────────────────────────────────────────────────────────────
  {
    id: 'study',
    patterns: [
      '\\bstudy\\b',
      "\\b(?:his|silas'?s?|your father'?s?) (?:office|desk|drawers?|papers|correspondence|private room)\\b",
      '\\bthe (?:desk|drawers?)\\b',
      "\\bwhat were you doing (?:near|in|by|at|outside) (?:the |his |silas'?s? |your father'?s? )?(?:study|desk|office)\\b",
      "\\bwhy were you (?:near|in|by|at|outside) (?:the |his |silas'?s? |your father'?s? )?(?:study|desk|office)\\b",
    ],
  },
  {
    id: 'letter',
    patterns: [
      '\\bletters?\\b',
      '\\b(?:envelope|keepsake)\\b',
      "\\byour (?:late |dead |deceased )?mother'?s? (?:letter|note|writing|handwriting|words)\\b",
      '\\bwhat did you (?:take|steal|remove|retrieve|grab|find|hide|pocket)\\b',
      '\\b(?:took|take|taken|stole|stolen|removed|retrieved|hid|hidden) (?:something|anything)\\b',
    ],
  },
  {
    id: 'will',
    patterns: [
      "\\b(?:his|the|a|her|your father'?s|silas'?s?) (?:new |revised |last |updated |changed )?will\\b",
      '\\b(?:testament|codicil)\\b',
      '\\b(?:chang|revis|rewr[io]t|amend|alter|redr[ae]w)\\w* (?:his |the |a )?will\\b',
      '\\b(?:argu(?:e|ed|ing|ment)|fought|quarrel\\w*|falling out)\\b',
      '\\b(?:a |the )?(?:fight|row) with (?:him|your father|silas)\\b',
      '\\b(?:lawyer|solicitor|executor)\\b',
    ],
  },
  {
    id: 'inheritance',
    patterns: [
      '\\b(?:dis)?inherit\\w*\\b',
      "\\b(?:his|the|your father'?s|silas'?s?) (?:estate|fortune|money|wealth)\\b",
      '\\bbeneficiar\\w*\\b',
      '\\bcut (?:you|her) (?:out|off)\\b',
      '\\bwho (?:gets|benefits|stands to gain|profits)\\b',
      '\\bwhat (?:do|did) you (?:get|stand to gain|stand to lose|lose)\\b',
    ],
  },
  {
    id: 'mara_movements',
    patterns: [
      '\\bmara\\b.*\\b(?:where|see|saw|seen|corridor|hall|hallway|movements?|near|around|go|went|leave|left|whereabouts)\\b',
      '\\b(?:where|see|saw|seen|notic\\w*|spot\\w*)\\b.*\\bmara\\b',
      '\\b(?:did you see|did you notice|was there) (?:anyone|anybody|someone|somebody)\\b',
      '\\b(?:corridor|hallway|passage)\\b',
      '\\b(?:movements?|whereabouts)\\b',
      '\\bwhere was (?:everyone|everybody)\\b',
      '\\b(?:between|around|after|before) 9(?::\\d\\d)?\\b',
    ],
  },

  // ── Mara ───────────────────────────────────────────────────────────────────
  {
    id: 'archive_discrepancy',
    patterns: [
      '\\bdiscrepanc\\w*\\b',
      '\\b(?:archive|catalog(?:ue)?|collection|inventory|holdings)\\b.*\\b(?:wrong|mismatch\\w*|gaps?|problems?|issues?|swap\\w*|replac\\w*|fakes?|copies|irregular\\w*)\\b',
      '\\b(?:swapped|switched|replaced|substituted)\\b',
      '\\b(?:audit|inventory check|catalog(?:ue)? numbers?|condition reports?)\\b',
      "\\bdoesn't (?:match|add up)\\b",
    ],
  },
  {
    id: 'missing_masters',
    patterns: [
      '\\bmasters?\\b(?! console)',
      '\\boriginals?\\b',
      '\\b(?:missing|stolen|lost|gone) (?:tapes?|reels?|recordings?)\\b',
      '\\b(?:tapes?|reels?|recordings?) (?:are |were |went |is |was )?(?:missing|stolen|gone|lost)\\b',
      '\\b(?:steal\\w*|stole|stolen|theft|thief|pilfer\\w*|embezzl\\w*)\\b',
      '\\b(?:forg(?:ed|ery|eries)|fakes?|fraud\\w*|counterfeit\\w*)\\b',
    ],
  },
  {
    id: 'restoration',
    patterns: [
      '\\brestor\\w*\\b',
      '\\b(?:damaged|broken|repair\\w*) (?:tape|reel)s?\\b',
      '\\b(?:workstation|transfer|digiti[sz]\\w*)\\b',
      '\\bwhat were you (?:doing|working on)\\b',
      '\\b(?:in|at) the archive\\b',
      '\\byour (?:alibi|work)\\b',
    ],
  },
  {
    id: 'silas_revelation',
    patterns: [
      '\\b9:30\\b',
      '\\b(?:reveal\\w*|expos\\w*|unmask\\w*)\\b',
      '\\bwho was (?:he|silas) (?:going to|planning to|about to)\\b',
      '\\bwhat (?:was|did) (?:he|silas) (?:going to|planning|plan|discover|find|know)\\b',
      '\\b(?:threat\\w*|blackmail\\w*)\\b',
      '\\b(?:promised|planned) (?:recording|reveal|announcement)\\b',
    ],
  },
];
