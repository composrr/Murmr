import { Row, SectionHeader, Toggle, Segmented } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

export default function TextFormatting() {
  const { settings, update } = useSettings();

  if (!settings) {
    return (
      <div className="max-w-[720px]">
        <CategoryHeader id="text" />
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      </div>
    );
  }

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="text" />

      <Row name="Auto-capitalize" hint="Sentence starts and standalone i → I">
        <Toggle on={settings.auto_capitalize} onChange={(v) => update({ auto_capitalize: v })} />
      </Row>
      <Row name="Auto-period" hint="Append a trailing . if you didn't end with punctuation">
        <Toggle on={settings.auto_period} onChange={(v) => update({ auto_period: v })} />
      </Row>
      <Row name="Strip filler words" hint='Removes "um", "uh", "you know", etc.'>
        <Toggle on={settings.strip_fillers} onChange={(v) => update({ strip_fillers: v })} />
      </Row>
      <Row name="Filler word list" hint="Edit the words Murmr quietly removes">
        <Segmented
          value="default"
          options={[{ value: 'default', label: `${settings.filler_words.length} words` }]}
          onChange={() => {}}
          disabled
        />
      </Row>
      <Row
        name="Auto numbered lists"
        hint='Say "One. First item. Two. Second item." and Murmr formats it as a real numbered list.'
      >
        <Toggle
          on={settings.auto_numbered_lists}
          onChange={(v) => update({ auto_numbered_lists: v })}
        />
      </Row>
      <Row
        name="Literal mode"
        hint="Type exactly what I said — skip filler-strip, auto-correct, capitalization, and formatting"
      >
        <Toggle on={settings.literal_mode} onChange={(v) => update({ literal_mode: v })} />
      </Row>
      <Row
        name="Auto bulleted lists"
        hint='Say "bullet … bullet …" to format an unordered list'
      >
        <Toggle
          on={settings.auto_bulleted_lists}
          onChange={(v) => update({ auto_bulleted_lists: v })}
        />
      </Row>
      <Row
        name="Smart spacing"
        hint="Add a space between back-to-back dictations so they don't run together"
      >
        <Toggle on={settings.smart_spacing} onChange={(v) => update({ smart_spacing: v })} />
      </Row>
      <Row
        name="Smart lists"
        hint='Turn a spoken list ("I need milk, eggs, and bread") into a clean bulleted or numbered list automatically — no need to say "one, two" or "bullet".'
      >
        <Toggle on={settings.auto_smart_lists} onChange={(v) => update({ auto_smart_lists: v })} />
      </Row>
      <Row
        name="Fuzzy-correct names"
        hint="Snap near-miss words to your Dictionary entries"
      >
        <Toggle on={settings.fuzzy_dictionary} onChange={(v) => update({ fuzzy_dictionary: v })} />
      </Row>

      <SectionHeader>Voice commands</SectionHeader>
      <Row name='"period" → .' hint="Spoken at end of utterance becomes punctuation">
        <Toggle
          on={settings.voice_command_period}
          onChange={(v) => update({ voice_command_period: v })}
        />
      </Row>
      <Row name='"comma" → ,' hint="Useful but turns off if you talk about basketball">
        <Toggle
          on={settings.voice_command_comma}
          onChange={(v) => update({ voice_command_comma: v })}
        />
      </Row>
      <Row name='"question mark" → ?'>
        <Toggle
          on={settings.voice_command_question}
          onChange={(v) => update({ voice_command_question: v })}
        />
      </Row>
      <Row name='"exclamation point" → !'>
        <Toggle
          on={settings.voice_command_exclamation}
          onChange={(v) => update({ voice_command_exclamation: v })}
        />
      </Row>
      <Row name='"new line" → \n'>
        <Toggle
          on={settings.voice_command_new_line}
          onChange={(v) => update({ voice_command_new_line: v })}
        />
      </Row>
      <Row name='"new paragraph" → \n\n'>
        <Toggle
          on={settings.voice_command_new_paragraph}
          onChange={(v) => update({ voice_command_new_paragraph: v })}
        />
      </Row>
      <Row
        name="Code symbols"
        hint='"colon", "open paren", "backtick", etc. become literal symbols'
      >
        <Toggle
          on={settings.voice_command_symbols}
          onChange={(v) => update({ voice_command_symbols: v })}
        />
      </Row>


    </div>
  );
}
