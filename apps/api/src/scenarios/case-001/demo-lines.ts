import type { CharacterId } from '@dead-air/shared';

/**
 * Authored responses for demo mode (context D11), picked by detected topic. SERVER ONLY.
 * Rules: each line is in character, states only facts that character knows, and reveals a secret
 * only under a topic that opens that secret's disclosure gate without prerequisites. Mara never
 * confesses, never mentions the theft, and only references her public archive claim.
 */
export interface DemoLineSet {
  /** Lines for any message that matches none of this character's topics. */
  generic: string[];
  /** Topic id → lines. */
  topics: Partial<Record<string, string[]>>;
}

export const demoLines: Record<CharacterId, DemoLineSet> = {
  evelyn: {
    generic: [
      'My father collected voices because people, eventually, stopped telling him what he wanted to hear.',
      'You can accuse me of being a terrible daughter. You cannot make that the same thing as murder.',
      'Ask me something specific, detective. Vague questions in this house tend to get vague lies.',
      'Everyone here had a reason to dread 9:30. Mine is simply the easiest to see.',
    ],
    topics: {
      study: [
        'Yes, I went into his study. At 8:58, if you need the minute. I took a letter my mother wrote. It was hers, and then it was mine. Nothing else.',
        "The study. Of course. I went in to take back a letter from my late mother. He kept it like a hostage. I didn't touch him, and I didn't touch anything else.",
        'I was in the study before 9:00, not after. I wanted one thing from that desk, a letter, and I took it. Make of that what you like.',
      ],
      letter: [
        "It's a letter from my mother. My father kept it locked away because he knew what it meant to me. At 8:58 I took it back. That is the whole crime.",
        'The letter is private. It concerns my mother, not my father, and certainly not his death. I took it from the study. I would do it again.',
        "You want to know what I took? A letter. My mother's handwriting. I was afraid it would make me look guilty, and apparently I was right.",
      ],
      will: [
        'He had changed his will. Recently. I was no longer in it. That is what we argued about tonight, since you will hear it from someone eventually.',
        'The will. Yes. He rewrote it to remove me, and he made sure I knew. We argued. Arguing with my father was never the same thing as killing him.',
        'He revised his will to cut me out. If you are looking for a motive, there it is, gift-wrapped. I would still like you to find the person who used one.',
      ],
      inheritance: [
        'My inheritance is gone. He removed me from his will before he died. So, no, detective, I gain nothing from tonight except a funeral.',
        "Money? He took care of that. I'm out of the will. Whatever you think I stood to gain, I had already lost it.",
        'People keep assuming I benefit. He changed the will. I was cut out. Ask the lawyers if you doubt me.',
      ],
      mara_movements: [
        "I saw Mara near the archive corridor. Shortly before 9:10, I think, though I can't swear to the minute. She was walking with purpose.",
        "Mara? She was in the archive corridor at some point before 9:10. I noticed because she didn't look at me, and Mara always looks at people.",
        "I can tell you I saw Mara near the archive corridor, a little before 9:10. I can't tell you exactly when, and I won't pretend I can.",
      ],
    },
  },

  soren: {
    generic: [
      'A voice can be recorded. A body cannot negotiate with time.',
      'I will discuss what I observed. I will not invent certainty to make your investigation easier.',
      'Ask me a precise question, detective, and I will give you as precise an answer as I can.',
      'I last saw Silas alive at around 8:45. He was conscious, irritable, and entirely himself.',
    ],
    topics: {
      death_time: [
        'Based on my examination, death occurred between 9:04 and 9:09. I am confident of that window. It is uncomfortable, given what we all heard at 9:17.',
        'Between 9:04 and 9:09. Not later. Whatever played through the speakers at 9:17, it was not a living man speaking.',
        'I would place death between 9:04 and 9:09. I last saw him alive at around 8:45. The 9:17 message does not fit inside those facts.',
      ],
      body_condition: [
        'I examined him after the door was forced. The condition of the body places death between 9:04 and 9:09. I will spare you the clinical detail.',
        'His body told me more than the speakers did. Death came between 9:04 and 9:09, well before the 9:17 message.',
        'I examined Silas once I reached the room, after the door had been forced. The signs were consistent. He died between 9:04 and 9:09.',
      ],
      medical_state: [
        'Silas had a serious condition. It did not kill him tonight. From what I saw of the body, he died between 9:04 and 9:09.',
        "His health was poor, and more advanced than he admitted. But illness is not what happened in that room, and it doesn't move the window: 9:04 to 9:09.",
        'He was unwell, yes. I treated him for years. That is precisely why I can tell you death came between 9:04 and 9:09, not at 9:17.',
      ],
      '917_message': [
        'The 9:17 message is not proof of life. My examination places death between 9:04 and 9:09. A voice can be recorded. A body cannot negotiate with time.',
        'Everyone keeps telling me they heard him at 9:17. I believe they heard something. Medically, he was already dead by then: between 9:04 and 9:09.',
        'If you are asking whether the 9:17 broadcast proves he was alive, the answer is no. He died between 9:04 and 9:09.',
      ],
      medical_records: [
        'There is one report I would write differently if I could. It concerned an earlier diagnosis, not his death. I am not proud of it.',
        'My records. Yes. I altered one report to conceal an earlier error about his condition. Silas found out. That is shameful. It is not murder.',
        'I falsified a report about his condition, once, to protect my reputation. Silas knew. I am telling you because I would rather you hear it from me.',
      ],
    },
  },

  jonah: {
    generic: [
      "Cameras don't fail in neat little windows. People make them fail.",
      "I don't speculate. Ask me about something I can check.",
      "Storm's got half my system underwater. Ask your question.",
      'I was the one who forced that door at 9:24. With Evelyn. Room was sealed tight.',
    ],
    topics: {
      access_log: [
        "Badge export says Mara's archive credential went into the Echo Room at 9:03 and came out at 9:08. That's what the system recorded. Why, I can't tell you.",
        "Access log's clean enough. One entry that matters: Mara's credential. In at 9:03, out at 9:08.",
        "I pulled the badge records. Mara's credential, Echo Room, 9:03 in, 9:08 out. Draw your own lines.",
      ],
      echo_room_access: [
        "Who went in? Mara's credential did. 9:03 in, 9:08 out. The latch locks itself when the door shuts, which is why we had to force it at 9:24.",
        "Mara's credential opened the Echo Room at 9:03 and logged out at 9:08. What she was doing in there, I can't tell you.",
        "Mara's badge went in at 9:03 and out at 9:08. Room seals itself behind you, magnetic latch. That's why we had to force it.",
      ],
      security_records: [
        "Security export shows Mara's credential in the Echo Room from 9:03 to 9:08. And yes, Silas was going to fire me over my logs. Doesn't change what they say.",
        'My records are messy. Silas planned to report that. But the badge data is solid: Mara, Echo Room, 9:03 in, 9:08 out.',
        "You want the logs? Mara's credential, 9:03 in, 9:08 out. You'll also hear Silas wanted me gone. Both true. Only one's about the murder.",
      ],
      camera_outage: [
        "I kept one camera dark. I didn't kill the man. Switched it off at 9:00 to hide a courier who'd already left before 8:30. Nothing to do with Silas.",
        "Storm didn't take that camera out. I did, at 9:00. Private delivery, courier gone before 8:30. Stupid, yes. Murder, no.",
        "Cameras don't fail in neat little windows. That one failed because I turned it off at 9:00. It covered a courier, long gone before 8:30.",
      ],
    },
  },

  celia: {
    generic: [
      'The strange thing about a recording is that it never changes its story. People do.',
      "Isn't it interesting that everyone agrees on the 9:17 message and on almost nothing else?",
      "Ask me something sharper, detective. I'll tell you what I think, and I'll tell you when it's only a theory.",
      "Silas promised to expose someone at 9:30. Doesn't it make you wonder who was counting the minutes?",
    ],
    topics: {
      broadcast_audio: [
        "Live? No, I don't think it was. There was a faint double-click and a low hum, the same hum as a calibration recording played earlier tonight.",
        "Did it sound live to you? It sounded rehearsed to me. Same background hum as an earlier calibration recording, plus a little double-click. Voices don't do that.",
        "That message had a double-click at the start and an identical hum to a calibration tape from earlier. Someone pressed play, detective. Who, I can't say.",
      ],
      sound_anomaly: [
        "Yes. A double-click, very faint, and a background hum identical to a calibration recording from earlier. A live voice wouldn't carry that room tone.",
        "The anomaly? Two tiny clicks and a hum I'd heard before, during a calibration recording. The 9:17 message wasn't live. I'd bet my byline on it.",
        "There was a click-click and a hum underneath it. Same hum as an earlier calibration session. So, what does it mean when a dead man's voice repeats old room noise?",
      ],
      recorder: [
        "This? It's for interviews. But since you're interested in sound: the 9:17 message had a double-click and the same hum as an earlier calibration recording.",
        'My recorder has a short snippet of the 9:17 message. Listen for the double-click, and the hum. It matches a calibration recording from earlier.',
        "Journalists carry recorders, detective. Mine caught the 9:17 message. There's a double-click and an old hum on it. Not live.",
      ],
      '917_message': [
        'The 9:17 message? Everyone says they heard him alive. I heard a double-click and a hum that matched a calibration recording from earlier. Not live.',
        "I don't think Silas said those words at 9:17. I think a machine did. The hum gives it away.",
        "Not yet. I'm still listening. Leave me alone. Lovely line. Shame about the double-click and the recycled background hum.",
      ],
      recording: [
        "I have a recording, detective. I don't have a confession. Yes, I recorded parts of the evening without asking. Hardly the worst thing that happened here.",
        "Did I record people? Some of the evening, quietly. It's unethical, I know. I'd still rather you judge me on what's on the tape.",
        'Fine. I was recording. Conversations, the room, bits of the evening. If you want my ethics, ask later. If you want something useful, ask me about the tape.',
      ],
      collection_irregularities: [
        "My source swore some of the originals in this collection weren't originals anymore. Restoration copies on the shelves. I never got proof. I came here hoping for it.",
        'Irregularities? I was told some masters had been quietly swapped for restoration copies. I wanted the exclusive. I was afraid Silas would expose my source first.',
        "A source of mine claimed the collection had been hollowed out, originals replaced with copies. I don't know by whom. Isn't that what Silas was about to say?",
      ],
      silas_revelation: [
        "What was he going to reveal at 9:30? I told everyone I didn't know. Honestly? I was afraid it involved my source, and my exclusive.",
        "Silas liked an audience. 9:30 was going to be a performance. I'll admit I was worried my name would be in it.",
        "I wanted his collection for a story, and I had a source he wouldn't have liked. So yes, 9:30 frightened me a little. Not enough to kill anyone.",
      ],
    },
  },

  mara: {
    generic: [
      'Archives are built to preserve what time would otherwise erase. People often mistake preservation for ownership.',
      'You have a sequence of events. Whether you have the correct interpretation is another matter.',
      'I was in the archive between 9:00 and 9:20, restoring a damaged tape. The work does not pause for storms.',
    ],
    topics: {
      archive_discrepancy: [
        'Every item in that archive has a catalogue number and a condition report. If an entry troubles you, show it to me and we will look at it together.',
        'A collection this old is never perfectly consistent. Labels drift. Conditions change. I would be careful about calling history a discrepancy.',
        'If you have found an error in the catalogue, show me. That is my work. It was always my work.',
      ],
      missing_masters: [
        'Masters are fragile, detective. They are handled, transferred, preserved. People who do not do this work often mistake care for concealment.',
        'How the masters are kept was a matter between Silas and me. I would rather discuss it with someone who understands the work.',
        'Whether recordings are kept the way Silas preferred is a separate question from whether they are cared for. Mine always were.',
      ],
      restoration: [
        'I was restoring a damaged tape between 9:00 and 9:20. The workstation will show it was running. That is what restoration looks like.',
        'Restoration is slow, careful work. I was in the archive between 9:00 and 9:20, with a tape that needed me more than any of the guests did.',
        'Between 9:00 and 9:20 I gave a damaged tape my full attention. Restoration does not forgive distraction.',
      ],
      silas_revelation: [
        'Silas enjoyed announcements. At 9:30 he intended to embarrass someone. He was good at that.',
        'I do not know what he planned to play at 9:30. I know he enjoyed making people wait for it.',
        'He promised a recording that would expose one of us. Silas often confused exposure with truth.',
        'Silas and I disagreed about how the archive should be kept. Professionals often do. That is not a reason to fear 9:30.',
      ],
    },
  },
};
