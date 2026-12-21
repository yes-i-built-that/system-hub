/*
  library-starters.js — the pages the Library starts with.

  These are only a starting point. The first time the Library opens, each
  one is copied into the phone's database, and from then on the copy there
  is what everyone sees and edits. Changing this file later does NOT change
  pages already on the phone; it only affects new phones, or the
  "Bring back missing starter pages" button.

  Each page has:
    id       a fixed name starting with "starter-". Fixed ids are how the
             app knows a starter page is already there, so it never adds
             the same one twice.
    section  one of the section ids in library.js (glossary, welcome,
             grounding, lore, resources)
    title, text  what people see

  The text uses `backticks` instead of "quotes". Backtick strings (called
  "template literals") can run over several lines, which makes longer
  pages much easier to write.

  Words in [square brackets] are blanks for the system to fill in.
*/

const STARTER_PAGES = [
  // ===== Glossary =====
  // Plural communities use many of these words in slightly different ways.
  // These are gentle, common meanings; change them to match how you use them.
  {
    id: "starter-glossary-plural",
    section: "glossary",
    title: "Plural / plurality",
    text: `Having more than one person (or self, or part) sharing one body. Some systems formed through trauma, such as with DID or OSDD, and some describe other experiences.

Every system gets to choose the words that fit it.`,
  },
  {
    id: "starter-glossary-system",
    section: "glossary",
    title: "System",
    text: `Everyone who shares this body, together. "The system" means all of us.`,
  },
  {
    id: "starter-glossary-headmate",
    section: "glossary",
    title: "Headmate / alter / member",
    text: `One of the people in the system. Different systems prefer different words. In this app we call everyone a member.`,
  },
  {
    id: "starter-glossary-front",
    section: "glossary",
    title: "Front / fronting",
    text: `Being the one in control of the body, the one who is "out" and interacting with the world right now.`,
  },
  {
    id: "starter-glossary-cofront",
    section: "glossary",
    title: "Co-fronting / co-conscious (co-con)",
    text: `Co-fronting: more than one member at the front at the same time, sharing control or both present.

Co-conscious: a member who isn't fronting but is aware of what's happening and can see or hear it from inside.`,
  },
  {
    id: "starter-glossary-switch",
    section: "glossary",
    title: "Switch",
    text: `When who is fronting changes. Switches can be quick or slow, smooth or bumpy, and sometimes feel blurry for a while.`,
  },
  {
    id: "starter-glossary-blurry",
    section: "glossary",
    title: "Blurry / blended",
    text: `When it's hard to tell who is fronting, or two members feel mixed together. It's okay not to know. "Blurry" is a perfectly good answer to "Who's here?".`,
  },
  {
    id: "starter-glossary-host",
    section: "glossary",
    title: "Host",
    text: `The member who fronts most often or handles most of daily life. Some systems have more than one host, or none.`,
  },
  {
    id: "starter-glossary-little",
    section: "glossary",
    title: "Little",
    text: `A member who is a child, or feels young. Littles may need simpler words, more comfort, and an adult member nearby to help.`,
  },
  {
    id: "starter-glossary-introject",
    section: "glossary",
    title: "Introject",
    text: `A member based on someone or something from outside the system, such as a character (sometimes called a fictive) or a real person (sometimes called a factive). An introject is their own person, not a copy.`,
  },
  {
    id: "starter-glossary-innerworld",
    section: "glossary",
    title: "Inner world / headspace",
    text: `A place inside, imagined or felt, where members can be when they aren't fronting. Not every system has one.`,
  },
  {
    id: "starter-glossary-dormant",
    section: "glossary",
    title: "Dormant",
    text: `A member who hasn't been around for a long time. They may come back one day. They're still part of the system.`,
  },
  {
    id: "starter-glossary-fusion",
    section: "glossary",
    title: "Fusion / fused",
    text: `When two or more members join together into one. It can be planned or happen on its own, and it can feel like a loss, a relief, or both. Fused members keep their place in this app.`,
  },

  // ===== Welcome guide for new headmates =====
  {
    id: "starter-welcome-hello",
    section: "welcome",
    title: "Welcome, new headmate",
    text: `Hi, and welcome. You're safe here, and you're not in trouble.

You share this body with other people. We call ourselves [system name]. Nobody expects you to know how everything works yet. Take your time.

Some first steps:
• Have a look at the date and where you are (see "Checking in with today" in Grounding & coping).
• Read "Who's here" below to meet everyone.
• When you're ready, add yourself on the Members page. You can leave anything blank and fill it in later.`,
  },
  {
    id: "starter-welcome-whos-here",
    section: "welcome",
    title: "Who's here",
    text: `The Members page has everyone's details. A quick introduction:

• [Name]: [one line about them, e.g. "usually fronts for work, ask them about bills"]
• [Name]: [one line]
• [Name]: [one line]`,
  },
  {
    id: "starter-welcome-help",
    section: "welcome",
    title: "Who to go to for help",
    text: `If you're scared, confused or need something:

• Inside: [name], who [how they help]
• Outside (someone we trust): [name], [how to reach them]
• If it's an emergency: [local emergency number]`,
  },
  {
    id: "starter-welcome-rules",
    section: "welcome",
    title: "House rules",
    text: `A few things we've agreed on, to keep the body and each other safe:

1. [e.g. Leave a note in the app if you did something important while fronting]
2. [e.g. Ask before spending money over a certain amount]
3. [e.g. Littles don't use the stove without help]

These can change. Talk about it with everyone first.`,
  },
  {
    id: "starter-welcome-comfort",
    section: "welcome",
    title: "Comfort items and where to find them",
    text: `• [Item]: [where it is]
• [Item]: [where it is]
• Favourite snacks: [where]
• Something soft to hold: [where]`,
  },
  {
    id: "starter-welcome-app",
    section: "welcome",
    title: "How this app works",
    text: `• Who's here? (top of the screen): pick your name to switch the app to your colours. Pick "No one picked" if you'd rather not.
• Members: everyone in the system. Add yourself whenever you're ready.
• Library: this page. Anyone can edit or add pages.
• Backup: makes a copy of everything, to keep somewhere safe.

Everything stays on this phone. Nothing is sent anywhere.`,
  },

  // ===== Grounding & coping =====
  {
    id: "starter-grounding-today",
    section: "grounding",
    title: "Checking in with today",
    text: `Useful right after a switch, or when things feel strange or far away.

Look around and answer, out loud or in your head:
• What is today's date? (Check the phone.)
• Where is the body right now?
• How old is the body? [age]
• Is anything urgent happening right now? If not, there's time to settle.

You're here, now, and you're safe enough to take a breath.`,
  },
  {
    id: "starter-grounding-54321",
    section: "grounding",
    title: "5-4-3-2-1",
    text: `Notice, slowly:
• 5 things you can see
• 4 things you can touch (feel each one)
• 3 things you can hear
• 2 things you can smell
• 1 thing you can taste

It's fine to do just part of it. The point is to bring your attention back to right here.`,
  },
  {
    id: "starter-grounding-breathing",
    section: "grounding",
    title: "Box breathing",
    text: `Breathe in through your nose while counting to 4.
Hold for 4.
Breathe out slowly for 4.
Hold for 4.

Repeat four times, or as long as it helps. If holding your breath feels bad, skip the holds and just make the breath out longer than the breath in.`,
  },
  {
    id: "starter-grounding-senses",
    section: "grounding",
    title: "Quick sensory grounding",
    text: `Pick whatever's nearby:
• Hold something cold, like an ice cube or a cold drink
• Wrap up in a heavy blanket
• Smell something strong and familiar: [e.g. a favourite lotion]
• Press your feet flat into the floor and notice it holding you up
• Name the colours around you out loud`,
  },
  {
    id: "starter-grounding-safeplace",
    section: "grounding",
    title: "Safe place",
    text: `Read this slowly, or have someone inside read it to you.

Think of a place where you feel safe. It can be real or imagined. [Describe your safe place here: what it looks like, sounds like, smells like.]

Notice the ground under you there. Notice the temperature. Nothing here can hurt you. You can stay as long as you need and come back any time.`,
  },

  // ===== System lore =====
  {
    id: "starter-lore-innerworld",
    section: "lore",
    title: "Our inner world",
    text: `[What it looks like, the places in it, who tends to be where. Leave this out if you don't have one.]`,
  },
  {
    id: "starter-lore-story",
    section: "lore",
    title: "Our story",
    text: `[How we found out we're plural, important moments, how we've changed. Share as much or as little as feels right.]`,
  },
  {
    id: "starter-lore-agreements",
    section: "lore",
    title: "Our agreements",
    text: `[Promises we've made to each other, e.g. how we decide things together, how we look after littles, how we handle arguments.]`,
  },

  // ===== Trusted resources =====
  {
    id: "starter-resources-crisis",
    section: "resources",
    title: "In a crisis",
    text: `• Emergency: [local emergency number]
• Crisis line: [number]. In the US you can call or text 988.
• Someone we trust: [name and number]
• Our therapist or doctor: [name and number]`,
  },
  {
    id: "starter-resources-reading",
    section: "resources",
    title: "Reading and links",
    text: `Things that might help. Check they suit you before relying on them, and replace these with your own favourites. Paste a web link (starting https://) and it becomes tappable.

• ISSTD (International Society for the Study of Trauma and Dissociation), including a list of therapists who know about dissociation: https://www.isst-d.org
• Book: "Coping with Trauma-Related Dissociation" by Suzette Boon, Kathy Steele and Onno van der Hart (a skills workbook)
• [A website or community you trust]
• [A book, video or article that helped]`,
  },
];
