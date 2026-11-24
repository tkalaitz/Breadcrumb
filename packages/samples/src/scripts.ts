import type { Annotation, Disclosure } from "@breadcrumb/protocol";
import type { PromptRule } from "@breadcrumb/analytics";
import { Writer } from "./writer";

export interface SampleScript {
  id: string;
  writer: string;
  title: string;
  description: string;
  disclosure: Disclosure;
  redact: number[];
  expectedPrompts: PromptRule[];
  run(): { w: Writer; annotations: Annotation[] };
}

const noAI: Disclosure = { policyTier: "limited", usedAI: false, tasks: [], tools: [] };

// ---------------------------------------------------------------------------
// 1. Iterative reviser: four sessions over five days, recursive revision.
// ---------------------------------------------------------------------------
const iterative: SampleScript = {
  id: "iterative-reviser",
  writer: "Maya Chen",
  title: "The Notebook",
  description: "Drafts across a week and returns to earlier paragraphs to revise them.",
  disclosure: noAI,
  redact: [],
  expectedPrompts: [],
  run() {
    const w = new Writer(101);
    w.sessionAt("2026-11-16T00:40:00Z").type("Notes: starter, grandmother, the flat loaves, the notebook. Patience?\n\n");

    w.sessionAt("2026-11-17T01:30:00Z")
      .type(
        "My grandmother kept a sourdough starter in a jar on the windowsill for thirty years. When I was sixteen, I decided I would bake bread from it, and I assumed the recipe was the important part.\n\n",
      )
      .type(
        "The first four loaves came out flat and sour. I followed the recipe exactly each time, so I blamed the flour, then the oven, then the starter itself. It was only when I started keeping a notebook, writing down the temperature of the kitchen, how long the dough rested, and what it felt like under my hands, that the loaves began to change.\n\n",
      )
      .type(
        "The notebook did not contain a better recipe. It contained a record of my attention. Reading it back, I could see that I had been rushing the second rise whenever I was impatient, which was most evenings.",
      );

    w.sessionAt("2026-11-19T02:05:00Z")
      .deleteText("Notes: starter, grandmother, the flat loaves, the notebook. Patience?\n\n")
      .replace(
        "My grandmother kept a sourdough starter in a jar on the windowsill for thirty years. When I was sixteen, I decided I would bake bread from it, and I assumed the recipe was the important part.",
        "For most of my life I believed that a good result came from a good set of instructions. Baking bread from my grandmother's thirty-year-old sourdough starter taught me otherwise.",
      )
      .replace(", so I blamed the flour, then the oven, then the starter itself.", ", so I blamed everything except myself: the flour, the oven, the starter.", {
        backspace: true,
      })
      .type(
        "\n\nI think about that notebook whenever I write. A draft is a lot like dough. It needs time, and it needs someone paying attention to what it is doing rather than to what the instructions say it should do.",
      );

    w.sessionAt("2026-11-21T15:15:00Z")
      .replace("a lot like dough", "closer to dough than to a recipe")
      .replace("which was most evenings", "which, at sixteen, was most evenings")
      .typeAfter("say it should do.", " The loaves I bake now are not perfect, but I know why each one turned out the way it did.");

    return { w, annotations: [] };
  },
};

// ---------------------------------------------------------------------------
// 2. Dictation user: large bursts of dictated text, which must never look like pasting.
// ---------------------------------------------------------------------------
const dictation: SampleScript = {
  id: "dictation-user",
  writer: "Jordan Ellis",
  title: "The List",
  description: "Drafts by dictation, then edits by keyboard. Large inserts, no prompts.",
  disclosure: {
    policyTier: "limited",
    usedAI: true,
    tasks: ["grammar-proofreading"],
    tools: [{ name: "Claude", notes: "Asked for a grammar check on the finished draft and accepted two comma fixes." }],
  },
  redact: [],
  expectedPrompts: [],
  run() {
    const w = new Writer(202);
    w.sessionAt("2026-11-17T20:00:00Z");
    const dictated = w.dictate(
      "I joined the robotics team in my sophomore year because a friend needed someone to sold her wires. I did not expect to stay. The team met in a basement classroom with one working outlet and a whiteboard nobody ever erased.\n\nOur robot failed its first competition in under a minute. A gear slipped, the arm locked, and we spent the rest of the match watching it spin in a slow circle. Afterward our captain did something I had never seen a team do. She asked each of us to write down everything we had changed in the last week, and when.",
    );
    w.replace("sold her", "solder", { backspace: true });

    w.sessionAt("2026-11-18T21:20:00Z");
    w.type("\n\n");
    w.dictate(
      "The list was the most useful thing we built that season. It showed that three people had adjusted the same gear without telling each other. Nobody had made a bad decision. ",
      "burst",
    );
    w.type("We had just made too many good ones in teh");
    w.autocorrect("teh", "the");
    w.type(" dark.");

    w.sessionAt("2026-11-20T16:00:00Z");
    w.type("\n\nI used to think of documentation as the boring part that happens after the real work. Now I think it is the real work, or at least the part that lets the rest of it add up. It was na");
    w.ime("ï");
    w.type("ve of me to think otherwise.");
    w.replace("I did not expect to stay.", "I did not expect to stay past October.");

    const annotations: Annotation[] = [
      { id: "jordan-dictation", kind: "assistive-tool", note: "I draft by dictation (an approved accommodation).", seqs: dictated },
    ];
    return { w, annotations };
  },
};

// ---------------------------------------------------------------------------
// 3. External paste: an unattributed 170-word paste (prompt), an annotated quotation (no prompt),
//    and a paste of text copied from the same document.
// ---------------------------------------------------------------------------
const PASTED_PASSAGE =
  "Historical maps are valuable primary sources because they capture not only geographic information but also the priorities, assumptions, and limitations of the people who created them. Each map reflects decisions about what to include and what to leave out, which features to emphasize, and how to represent uncertainty. Marginal annotations, in particular, offer rare insight into the working process of cartographers, revealing moments of doubt, correction, and collaboration that are usually invisible in the finished product. By examining these annotations, researchers can reconstruct how knowledge was produced and negotiated over time. This perspective encourages us to view maps not as fixed representations of reality, but as evolving documents shaped by human judgment. In this way, the study of historical cartography highlights the importance of process in understanding any created work. It reminds us that the final version of a document often conceals the many choices, revisions, and debates that made it possible.";

const paste: SampleScript = {
  id: "external-paste",
  writer: "Sam Okafor",
  title: "The Margins",
  description: "One large unattributed paste (raises a conversation prompt) and one annotated quotation (doesn't).",
  disclosure: noAI,
  redact: [],
  expectedPrompts: ["large-external-paste"],
  run() {
    const w = new Writer(303);
    w.sessionAt("2026-11-15T19:00:00Z").type(
      "Last spring I helped my town's historical society digitize a box of hand-drawn maps of the harbor. I thought the job would be scanning. It turned out to be mostly reading the margins, where the mapmakers had written notes to each other about what they were unsure of.",
    );

    w.sessionAt("2026-11-19T03:40:00Z");
    w.type("\n\n");
    w.paste(PASTED_PASSAGE);
    w.replace("valuable primary sources", "useful primary sources");
    w.type("\n\nOne surveyor, R. Alvarez, left a note in 1962 that I copied into my own notebook: ");
    const quote = w.paste(
      "“We drew the shoal where the old chart put it, but none of us believed it. I wrote ‘ask the fishermen’ beside it so the next person would know we were guessing.”",
    );

    w.sessionAt("2026-11-19T14:10:00Z");
    w.type(
      "\n\nThat note changed how I worked. I stopped trying to make each scan look clean and started photographing the margins separately, so the doubts would survive the digitizing. Sometimes the most honest thing on a map is a note that says ",
    );
    w.paste("ask the fishermen", "paste-internal");
    w.type(".");

    const annotations: Annotation[] = [
      {
        id: "sam-quote",
        kind: "quotation",
        citation: "R. Alvarez, margin note on Harbor Survey sheet 4 (1962). Sample source for this demo.",
        seqs: [quote, quote],
      },
    ];
    return { w, annotations };
  },
};

// ---------------------------------------------------------------------------
// 4. Redacted session: private brainstorming notes in session 1, deleted later, kept private.
// ---------------------------------------------------------------------------
const redacted: SampleScript = {
  id: "redacted-session",
  writer: "Riley Park",
  title: "The River",
  description: "The first session (personal brainstorming) is private. Verification still passes.",
  disclosure: {
    policyTier: "limited",
    usedAI: true,
    tasks: ["brainstorming"],
    tools: [{ name: "ChatGPT", notes: "Asked for topic ideas before starting. Didn't end up using any of them." }],
  },
  redact: [0],
  expectedPrompts: [],
  run() {
    const w = new Writer(404);
    const notes =
      "ideas??\n- summer job at the hardware store\n- quitting piano (too personal?)\n- the mural - YES. ms. d said i rushed the sketch phase and honestly she was right, still embarrassed\n\n";
    w.sessionAt("2026-11-17T03:30:00Z").type(notes);

    w.sessionAt("2026-11-17T23:00:00Z")
      .deleteText(notes)
      .type(
        "Last spring our art class painted a mural on the wall outside the cafeteria. I volunteered to design the section with the river, mostly because I thought it would be the easiest part.\n\n",
      )
      .type(
        "I skipped the sketching stage. I had a picture in my head and I wanted to get to the paint. Two days in, the river ran straight into a doorway, and the fish I had painted were the size of the kids walking past.\n\n",
      )
      .type("Painting over it took longer than painting it the first time.");

    w.sessionAt("2026-11-19T00:15:00Z")
      .replace(
        "Painting over it took longer than painting it the first time.",
        "Painting over my mistakes took longer than painting them in the first place. The second time, I made six small sketches on graph paper before I touched a brush, and I taped them to the wall beside the mural so I could check my scale as I went.",
      )
      .replace("I thought it would be the easiest part", "I assumed it would be the easiest part")
      .type(
        "\n\nThe finished river is not the most impressive part of the mural. But it is the part I can explain, from the first sketch to the last coat, and I have started to think that is what doing something well actually means.",
      );

    return { w, annotations: [] };
  },
};

export const SAMPLE_SCRIPTS: readonly SampleScript[] = [iterative, dictation, paste, redacted];
