//! Sound-alike words: the speech model hears "pen" and "pin" as the same sound (many Americans say
//! them the same), so the words around it decide which one is written.
//!
//! [`fix`] changes a word only when its neighbours make the meaning clear, otherwise it stays as
//! heard. [`unsure`] lists the words that are still open, with the only spellings allowed, so a
//! language model can choose between them; [`pick`] applies that choice and accepts nothing else.
//!
//! Same file in composrr/Murmr and composrr/murmr-ios. Keep them equal.

use std::sync::OnceLock;

use regex::Regex;

/// `heard` words become `write` when the text before, after or anywhere in the sentence matches.
/// An empty pattern matches anything; `not_after` blocks the rule.
struct Rule {
    heard: &'static [&'static str],
    write: &'static str,
    before: &'static str,
    after: &'static str,
    sentence: &'static str,
    not_before: &'static str,
    not_after: &'static str,
}

const NONE: Rule = Rule {
    heard: &[], write: "", before: "", after: "", sentence: "", not_before: "", not_after: "",
};

const PEN: &[&str] = &["pen", "pin"];
const PENS: &[&str] = &["pens", "pins"];
const TOOL: &str = r"\b(ballpoint|ball point|fountain|gel|ink|felt tip|vape|bic|quill|insulin|epi|pig)$";
const WROTE_WITH: &str = r"\b(writ\w+|wrote|draw\w*|drew|jot\w*|doodl\w+|(sign|signed|signing) (it|this|that|them|the|my|your|his|her|off)|fill\w* (it|this|that|them|the) \w*).* with (a|an|the|my|your|his|her|that|this|some|those|these)( \w+)?$";
const WITH_PAPER: &str = r"^(and|or) (a |an |some |the |my |your )?(paper|pencils?|notebooks?|notepads?|pad|markers?|highlighters?)\b";
const PAPER_AND: &str = r"\b(paper|pencils?|notebooks?|notepads?|markers?|highlighters?) (and|or) ((a|an|some|the|my|your) )?$";
const TO_WRITE: &str = r"^(to (write|sign|draw|jot|take notes|fill)|((that|which) )?(i|you|we|he|she|they) ((can|could|should|would|always|usually|normally) )?(write|writes|wrote|sign|signed|draw|drew) with|(that )?(writes|wrote)|(is |was |just )*(ran |running )?out of ink)\b";
const INK: &str = r"\b(ink|ballpoint|handwriting|pencils?|(write|writing|draw|to sign) with)\b";
const FASTENER: &str = r"\b(safety|bobby|push|rolling|bowling|hair|lapel|hitch|firing|cotter|enamel|clevis|dowel|locking|tuning|sewing|straight|hinge|shear|grenade|map)$";
const ON_A_MAP: &str = r"^(cushions?|drop|drops|location|stripes?|(on|in) ((the|a|my|your) )?(google |apple )?maps?)\b";
/// "pin it down", "pin that to the top": the verb.
const PIN_VERB: &str = r"^(it|this|that|them|these|those) (to|on|up|down|in|at|onto|there|here)\b";
const ARTICLE: &str = r"\b(a|an|the|my|your|his|her|our|their|this|that|\w+ing)$";
const CLAUSE: &str = r"^(i|you|we|he|she|they|are|is|do|did|does|can|will|was|were|should|would)\b";

const RULES: &[Rule] = &[
    // PIN: the number.
    Rule { heard: PEN, write: "PIN", after: r"^(numbers?|codes?)\b", ..NONE },
    Rule { heard: PEN, write: "PIN", before: r"\b(debit|bank|atm|login|security|four digit|4 digit|sim|debit card|credit card)$", ..NONE },
    Rule { heard: PEN, write: "PIN", before: r"\b(enter|type|type in|reset|forgot) (your|my|the|his|her|a|their)( new)?$", ..NONE },
    // pin: the fastener, the map marker, the verb.
    Rule { heard: PEN, write: "pin", before: FASTENER, ..NONE },
    Rule { heard: PENS, write: "pins", before: FASTENER, ..NONE },
    Rule { heard: PEN, write: "pin", after: ON_A_MAP, ..NONE },
    Rule { heard: PENS, write: "pins", after: ON_A_MAP, ..NONE },
    Rule { heard: PEN, write: "pin", before: r"\bdrop (me |us |you |him |her |them )?a$", ..NONE },
    Rule { heard: PEN, write: "pin", after: PIN_VERB, not_before: ARTICLE, ..NONE },
    // pen: the thing you write with.
    Rule { heard: PEN, write: "pen", before: TOOL, ..NONE },
    Rule { heard: PENS, write: "pens", before: TOOL, ..NONE },
    Rule { heard: PEN, write: "pen", before: WROTE_WITH, ..NONE },
    Rule { heard: PENS, write: "pens", before: WROTE_WITH, ..NONE },
    Rule { heard: PEN, write: "pen", after: WITH_PAPER, ..NONE },
    Rule { heard: PENS, write: "pens", after: WITH_PAPER, ..NONE },
    Rule { heard: PEN, write: "pen", before: PAPER_AND, ..NONE },
    Rule { heard: PENS, write: "pens", before: PAPER_AND, ..NONE },
    Rule { heard: PEN, write: "pen", after: TO_WRITE, ..NONE },
    Rule { heard: PENS, write: "pens", after: TO_WRITE, ..NONE },
    Rule { heard: PEN, write: "pen", sentence: INK, ..NONE },
    Rule { heard: PENS, write: "pens", sentence: INK, ..NONE },
    // The same vowel in other words.
    Rule { heard: &["since", "cents", "scents"], write: "sense",
        before: r"\b(make|makes|making)( (no|any|more|perfect|total|little|much|some|complete|zero))?$",
        not_after: r"^(then|the|last|we|i|he|she|they|it|you|my|our|\d)", ..NONE },
    Rule { heard: &["since", "cents"], write: "sense", before: r"\bcommon$", ..NONE },
    Rule { heard: &["tin"], write: "ten",
        after: r"^(minutes?|hours?|days?|weeks?|months?|years?|seconds?|people|times|percent|dollars|bucks|more|o'clock|a\.?m|p\.?m|feet|pounds|of (them|us|those|these))\b", ..NONE },
    Rule { heard: &["mint"], write: "meant", before: r"\b(i|you|he|she|they|we|never|always)$", ..NONE },
    Rule { heard: &["win"], write: "when", before: r"^$", after: CLAUSE, ..NONE },
    Rule { heard: &["win"], write: "when",
        before: r"\b(know|knows|knew|remember|tell me|ask|asked|sure|idea|decide|see|wondering)$", after: CLAUSE, ..NONE },
    Rule { heard: &["hem"], write: "him",
        before: r"\b(with|for|from|tell|told|ask|asked|gave|give|let|call|called|text|texted|saw|see|about|of|help|send|sent|show|at)$",
        not_after: r"^(the|my|your|his|her|up|these|those|pants|dress)\b", ..NONE },
    Rule { heard: &["bin", "ben"], write: "been",
        before: r"\b(i've|we've|you've|they've|hasn't|haven't|hadn't|should've|could've|would've)$", ..NONE },
    Rule { heard: &["bin"], write: "been", before: r"\b(has|had|have)$", ..NONE },
];

/// Words that are often written wrong, with every spelling allowed in their place.
/// Only the ones the speech model really mixes up and that aren't in every sentence.
const OPEN: &[&[&str]] = &[
    &["pin", "pen", "PIN"],
    &["pins", "pens"],
    &["tin", "ten"],
    &["mint", "meant"],
    &["hem", "him"],
    &["bin", "been", "Ben"],
    &["alter", "altar"],
    &["prophet", "profit"],
    &["prey", "pray"],
    &["loose", "lose"],
    &["reel", "real"],
];
/// "PIN" is only offered when the message is about a secret number; models over-pick it otherwise.
const SECRET: &str = r"(?i)\b(phone|log(ging|ged)? ?in(to)?|account|bank|debit|credit card|(new|gift) card|atm|pass ?(word|code)|code|number|doors?|gate|garage|alarm|unlock|locked|security|secret|digits?|numbers|enter|keypad|sim)\b";
/// Common words that are only ever a target above: never questioned themselves.
const FINE: &[&str] = &["ten", "meant", "him", "been", "lose", "real"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unsure {
    pub heard: String,
    /// The whole text with this word left out as "____": a model that sees the word tends to repeat it.
    pub blanked: String,
    pub options: Vec<String>,
}

struct Ready {
    rule: &'static Rule,
    before: Option<Regex>,
    after: Option<Regex>,
    sentence: Option<Regex>,
    not_before: Option<Regex>,
    not_after: Option<Regex>,
}

fn rules() -> &'static [Ready] {
    static R: OnceLock<Vec<Ready>> = OnceLock::new();
    R.get_or_init(|| {
        let re = |p: &str| if p.is_empty() { None } else { Regex::new(p).ok() };
        RULES
            .iter()
            .map(|rule| Ready {
                rule,
                before: re(rule.before),
                after: re(rule.after),
                sentence: re(rule.sentence),
                not_before: re(rule.not_before),
                not_after: re(rule.not_after),
            })
            .collect()
    })
}

struct Word<'a> {
    start: usize,
    end: usize,
    text: &'a str,
    sentence: usize,
}

/// Words with their place in the text and the sentence they belong to.
fn words(text: &str) -> Vec<Word<'_>> {
    static W: OnceLock<Regex> = OnceLock::new();
    let re = W.get_or_init(|| Regex::new(r"[\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*").unwrap());
    let mut out: Vec<Word> = Vec::new();
    let mut sentence = 0;
    for m in re.find_iter(text) {
        if let Some(last) = out.last() {
            let gap = &text[last.end..m.start()];
            // "p.m. to": the dot belongs to the word.
            if gap.contains(['!', '?', '\n']) || (gap.contains('.') && !last.text.contains('.')) {
                sentence += 1;
            }
        }
        out.push(Word { start: m.start(), end: m.end(), text: m.as_str(), sentence });
    }
    out
}

/// The spelling the neighbours call for, or None when they don't settle it.
fn decide(words: &[Word], i: usize) -> Option<&'static str> {
    let heard = words[i].text.to_lowercase();
    if !RULES.iter().any(|r| r.heard.contains(&heard.as_str())) {
        return None;
    }
    let join = |w: &[Word]| {
        w.iter()
            .filter(|w| w.sentence == words[i].sentence)
            .map(|w| w.text.to_lowercase().replace('’', "'"))
            .collect::<Vec<_>>()
            .join(" ")
    };
    let (before, after) = (join(&words[..i]), join(&words[i + 1..]));
    let whole = format!("{before} | {after}");
    let hit = |re: &Option<Regex>, s: &str| re.as_ref().map_or(true, |r| r.is_match(s));
    let blocked = |re: &Option<Regex>, s: &str| re.as_ref().is_some_and(|r| r.is_match(s));
    rules()
        .iter()
        .find(|r| {
            r.rule.heard.contains(&heard.as_str())
                && hit(&r.before, &before)
                && hit(&r.after, &after)
                && hit(&r.sentence, &whole)
                && !blocked(&r.not_before, &before)
                && !blocked(&r.not_after, &after)
        })
        .map(|r| r.rule.write)
}

/// `write` with the capital the heard word had ("Pin" → "Pen", but "PIN" → "pen").
fn like(heard: &str, write: &str) -> String {
    let mut h = heard.chars();
    let capital = h.next().is_some_and(char::is_uppercase) && h.all(char::is_lowercase);
    let mut w = write.chars();
    match w.next() {
        Some(c) if capital => c.to_uppercase().collect::<String>() + w.as_str(),
        _ => write.to_string(),
    }
}

fn rebuild(text: &str, changes: &[(usize, usize, String)]) -> String {
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    for (start, end, new) in changes {
        out.push_str(&text[last..*start]);
        out.push_str(new);
        last = *end;
    }
    out.push_str(&text[last..]);
    out
}

/// Correct the sound-alikes whose neighbours make the meaning clear.
pub fn fix(text: &str) -> String {
    let ws = words(text);
    let changes: Vec<_> = (0..ws.len())
        .filter_map(|i| {
            let write = decide(&ws, i)?;
            // Already that word: keep it, with its capital.
            let same = write != "PIN" && ws[i].text != "PIN" && ws[i].text.eq_ignore_ascii_case(write);
            (!same).then(|| (ws[i].start, ws[i].end, like(ws[i].text, write)))
        })
        .collect();
    rebuild(text, &changes)
}

fn open(ws: &[Word]) -> Vec<(usize, &'static [&'static str])> {
    (0..ws.len())
        .filter_map(|i| {
            let heard = ws[i].text;
            if FINE.iter().any(|f| f.eq_ignore_ascii_case(heard)) || decide(ws, i).is_some() {
                return None;
            }
            OPEN.iter()
                .find(|o| o.iter().any(|w| w.eq_ignore_ascii_case(heard)))
                .map(|o| (i, *o))
        })
        .collect()
}

/// Words the rules can't settle, in order.
#[allow(dead_code)] // used on the iPhone
pub fn unsure(text: &str) -> Vec<Unsure> {
    static S: OnceLock<Regex> = OnceLock::new();
    let secret = S.get_or_init(|| Regex::new(SECRET).unwrap()).is_match(text);
    let ws = words(text);
    open(&ws)
        .into_iter()
        .map(|(i, o)| Unsure {
            heard: ws[i].text.to_string(),
            blanked: format!("{}____{}", &text[..ws[i].start], &text[ws[i].end..]),
            options: o.iter().filter(|s| secret || **s != "PIN").map(|s| s.to_string()).collect(),
        })
        .collect()
}

/// Apply one choice per [`unsure`] word. Anything that isn't one of its options leaves it as heard.
#[allow(dead_code)] // used on the iPhone
pub fn pick(text: &str, picks: &[String]) -> String {
    let ws = words(text);
    let spots = open(&ws);
    if spots.len() != picks.len() {
        return text.to_string();
    }
    let changes: Vec<_> = spots
        .iter()
        .zip(picks)
        .filter_map(|((i, options), p)| {
            let w = &ws[*i];
            let p = p.trim();
            let new = options.iter().find(|o| **o == p).or_else(|| options.iter().find(|o| o.eq_ignore_ascii_case(p)))?;
            Some((w.start, w.end, like(w.text, new)))
        })
        .collect();
    rebuild(text, &changes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pen_from_context() {
        for (said, want) in [
            ("Do you have a pin and paper", "Do you have a pen and paper"),
            ("I need a PIN to sign this", "I need a pen to sign this"),
            ("Can you sign it with a black pin", "Can you sign it with a black pen"),
            ("The pin ran out of ink", "The pen ran out of ink"),
            ("Bring pencils and pins", "Bring pencils and pens"),
            ("Pin and paper please", "Pen and paper please"),
            ("the word PIN, like something you write with", "the word pen, like something you write with"),
            ("I lost the pin I write with", "I lost the pen I write with"),
        ] {
            assert_eq!(fix(said), want);
        }
    }

    #[test]
    fn pin_and_pin_number_from_context() {
        for (said, want) in [
            ("I need a safety pen", "I need a safety pin"),
            ("Drop me a pen when you get there", "Drop me a pin when you get there"),
            ("Pen it to the top of the channel", "Pin it to the top of the channel"),
            ("Put a pen on the map", "Put a pin on the map"),
            ("What's the pin number", "What's the PIN number"),
            ("I forgot my pin", "I forgot my PIN"),
        ] {
            assert_eq!(fix(said), want);
        }
    }

    #[test]
    fn right_words_and_open_ones_stay() {
        for s in [
            "Write down the PIN",
            "Mike likes the birthday card pin",
            "Hang the sign with a pin",
            "Stick the pin that it came with in there",
            "Hand me that pin",
            "Hand me that pen",
            "Mark the spot with a pin",
            "I have been there since then",
            "It makes since we moved",
            "Win the game",
            "We want to win",
            "I need to hem the pants",
            "Can you have Ben call me",
            "Mint chocolate chip",
            "a tin of cookies",
            "We've sold ten since the open",
        ] {
            assert_eq!(fix(s), s);
        }
    }

    #[test]
    fn other_sound_alikes() {
        for (said, want) in [
            ("That makes since to me", "That makes sense to me"),
            ("Give me tin minutes", "Give me ten minutes"),
            ("That's what I mint", "That's what I meant"),
            ("Win are you coming", "When are you coming"),
            ("Let me know win you get there", "Let me know when you get there"),
            ("I gave it to Sam. Win did you see him", "I gave it to Sam. When did you see him"),
            ("Tell hem I said hi", "Tell him I said hi"),
            ("I've bin there", "I've been there"),
        ] {
            assert_eq!(fix(said), want);
        }
    }

    #[test]
    fn a_choice_can_only_be_a_listed_word() {
        let t = "Hand me that pin. I need a pen to sign it.";
        assert_eq!(unsure(t), vec![Unsure {
            heard: "pin".into(),
            blanked: "Hand me that ____. I need a pen to sign it.".into(),
            options: vec!["pin".into(), "pen".into()],
        }]);
        assert_eq!(unsure("Don't tell anyone the pin to your phone")[0].options, ["pin", "pen", "PIN"]);
        assert_eq!(pick(t, &["pen".into()]), "Hand me that pen. I need a pen to sign it.");
        assert_eq!(pick(t, &["marker".into()]), t);
        assert_eq!(pick(t, &[]), t);
        assert!(unsure("Ten of him have been there").is_empty());
        assert_eq!(pick("What is the PIN", &["PIN".into()]), "What is the PIN");
    }
}
