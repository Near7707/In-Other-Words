# In Other Words

A SillyTavern extension that turns what you type into natural roleplay lines in another language — using the scene, your persona, the character and your lorebook, the way you would if you asked an AI to translate it for you by hand.

[한국어 설명은 아래에 있어요.](#한국어)

## What it does

- **One floating button.** Write in your language, tap the ❝ button, and the translated line goes into the input box (or is sent right away, if you choose). Drag the button anywhere; it never covers the input bar. You can also put it in the input bar instead.
- **Three modes, plus Auto.**
  - **Translate** keeps your wording and turns it into natural lines.
  - **Interpret** works out what you meant from quick, messy notes (typos, missing spaces, "make it more dramatic") and writes the finished line. It still never adds things you did not write.
  - **Correct** polishes a line you wrote in the target language yourself. Pick a strength: *Minimal* (clear errors only), *Normal* (also what clearly sounds off to a native speaker) or *Natural* (reworded to read like a native speaker). Parts written in your own language are put into the target language; a line written all in your own language goes to your Auto mode instead (Translate or Interpret). A `::` note that says what you mean ("asking them to wait") is followed even if the line needs more words. The strength wins over your style and notes: they shape only the words that change, except at *Natural*.
  - **Study mode** (off by default) shows each fix with a short reason (🔴 error · 🟡 awkward · ⚪ preference · ⚠ may change the meaning). It may also add up to two 💬 tone notes: words left as they are that may sound ruder, colder or stiffer than you mean, or that are rarely used. The panel opens as soon as the correction is done. Only the corrected line goes into the chat. Replies get longer, so it asks for a longer reply.
  - **Review notes**: when you send a correction, its 🔴 errors, 🟡 awkward spots and 💬 tone notes are kept with the sentence around them (and the reason, if study mode was on). Parts you wrote in your own language and changes to the quote marks alone are left out. The same fix shows once with a count. Open them from quick settings → Review notes; filter by kind and language, export as a text file, or clear them. Up to 200, the oldest go first. They are saved as a file on your SillyTavern server (`inOtherWords-review-notes.json` in your user files), so your phone and PC see the same list.
  - **Show the original** (off by default; quick settings → Screen): under each message you translated and sent, what you wrote before it, as a small gray line or folded away ("Show original ▸"). It is never sent to the AI. It is kept inside the message in the chat file, so phone and PC both show it and it goes away with the message. Lines you edited a little before sending are marked, and so are messages edited after sending. Corrections can show the text before correction too (a separate switch). If another extension also translates what you type, turn it off, or the line is translated twice.
  - **Auto** (default for new installs) uses your chosen mode for text that is not in the target language, and corrects text already written in it.
- **One-time instructions.** Write `::` and an instruction at the end of a line (*I fold the fan shut :: more playful*). It is used for this message only and left out of the result. You can also type one in the panel after translating and redo.
- **Knows the scene.** Each translation can use:
  - your **persona sheet** (up to 3,000 characters by default, or a short **persona summary** if you make one — handy for long sheets),
  - a short **character summary** (made once, editable; until you make one, the card is used up to the same length),
  - Instead of making a summary, **Load sheet** puts the sheet itself in the summary box so you can trim it by hand. If the sheet is edited later, the notes screen says so. Summaries and notes follow a character when it is renamed.
  - **lorebook entries and translation notes** whose keywords appear in your text or the recent turns (only the matching ones, up to a limit),
  - the **recent turns** of the chat, with status/info blocks removed.
- **Keeps your voice.** It paraphrases where needed, keeps the emotional intensity as written, and never adds actions or feelings that are not in your text. It picks verbs that fit how an object or ability actually moves, based on your notes.
- **Notes and speaking styles.**
  - A **persona note** is kept for each persona and added for the one you are using: how your character speaks, how they address people, words they like. It is sent even when a summary is used.
  - A **character note** is kept for each character: anything only for talking with them (e.g. *speaks politely to this character*).
  - **Speaking styles** are named instructions (e.g. *Calm*, *Playful*) you switch between scenes from quick settings or the panel after translating. Each chat remembers its own style; a chat you have not picked one in starts with none (a renamed or branched chat counts as new). Quick settings can also add a new style (＋) or edit the one in use (✎) in place. A first install comes with seven starter styles (Calm, Playful, Warm, Blunt, Cold, Polite, Cocky); edit or delete them freely, and **Add starter styles** puts back any that are missing.
  - If your persona sheet says how your character talks, lines follow that voice by default.
  - Order: sheet voice → how you actually wrote the line → extra instructions (all chats) → persona note → character note → style → `::` note. The later one wins.
  - In quick settings, **Edit** opens the summaries and notes of the persona and the character right in the panel. They save as you type. Tap a name to fold it.
- **Translation notes.** Describe what a term is and how it is used (e.g. *a folding fan that is snapped open and flicked shut*), with keywords. When a keyword shows up, the note is used.
- **Shows what it used.** After a translation, tap the button again to see what was used and roughly how many tokens were sent. From there: switch the mode for just this message, add a one-time instruction, **Redo**, **Undo** (back to your original), **Sent prompt**.
- **Safe by default.**
  - It is a separate request. Nothing is added to your roleplay prompt, and your RP preset and instruct template are not mixed in.
  - If the chat changes or you edit the input box while it works, the result is thrown away.
  - Replies that are empty, still in the original language, contain the model's thinking, look cut off, or continue the story are rejected. Your original text stays.
  - Tap the button while it works to cancel.
- **Group chats:** persona and recent turns are used (character summaries and lorebook come later).
- **English and Korean interface.** It follows SillyTavern's language by default.

## Install

1. SillyTavern → Extensions → **Install extension**.
2. Paste `https://github.com/Near7707/In-Other-Words` and install.
3. Make sure the built-in **Connection Manager** extension is on and you have at least one connection profile.
4. Open **In Other Words** in the Extensions panel and choose a **connection profile** and a **target language**.

## Use

- **Tap** the ❝ button to translate.
- **Drag** it to move it.
- **While translating**, tap again to cancel.
- **After translating** (green dot), tap to see what was used, try another mode, add an instruction, redo, or undo.
- A small letter on the button shows a fixed mode: **T** = Translate, **I** = Interpret, **✎** = Correct. No letter = Auto.
- **Long-press** (or right-click on PC) for quick settings. You can also open them from the **wand menu → In Other Words**, even when the button is hidden. All settings are in the Extensions panel.
- **Last result** at the top of quick settings opens the last translation or correction again (with its fixes), even after it was sent or after a reload. Redo and Use original work when the input box is empty, in the chat it came from. Only the last one is kept, on this device (not on the server). The sent prompt is kept until you reload.

## Settings

| Setting | What it does |
|---|---|
| Target language | The language to write in. Pick one, or type another. |
| Connection profile | The model used for translation. |
| Mode | Auto / Translate / Interpret / Correct. Auto also has *Mode used by Auto*. |
| Strength · Study mode | How much Correct changes, and whether each fix comes with a reason. |
| After translating | Put the result in the input box, or send it right away. Interpret, and Correct with Study mode on, always wait in the input box. |
| Dialogue quotes | As written (leave the model's quotes), Like source (drop quotes wrapping the whole result when your text has none), or Always "…" (wrap a one-line result without quotes or *actions*). Translate and interpret only. |
| One-time instruction mark | `::` by default. Marks already used in roleplay text or macros (`//`, `;;`, `!!`, `~~`, `#`, `{{ }}`…) cannot be used. |
| Persona / character summary / lorebook / notes | Turn each kind of reference on or off. |
| Recent turns | How many recent exchanges to include (0–10). |
| Lorebook & notes max | How many matching entries to include. Notes come first. |
| Character summary & note | Make, edit or remake the short version of the current character, and its note. |
| Translation notes | Name, target-language term, what it is, how it is used, keywords. |
| Phrases to avoid / extra instructions | Wording rules sent with every translation. |
| Persona summary & note | A short version of the persona sheet (sent instead of the sheet), and one note per persona. Background facts in notes are used only for understanding. |
| Sheet length without a summary | How much of a persona sheet or card is sent when there is no summary (default 3,000 characters, 0 = no limit). |
| Speaking styles | Add, edit or delete named styles, add the starter styles back, and pick the one for the open chat (each chat keeps its own). |
| Button position | Floating (drag to move) or in the input bar (left). Phones and wide screens keep their own spot; reset moves back only the one you are using. |
| Language | Interface language: Auto (SillyTavern) / English / 한국어. |

### Tips

- Keywords match text as written. Use the forms that actually appear in your sentences. Very short keywords (one letter) match almost everything.
- Models that print their thinking may mix it into the reply. If that happens, the result is rejected and your text is kept.

## Notes

- Needs a recent SillyTavern (latest release or staging) with the built-in Connection Manager.
- Another extension or SillyTavern's own Chat Translation set to translate your input automatically can translate the message a second time. In Other Words shows a warning if it notices this.
- Coming later: character summaries in group chats.

## License

AGPL-3.0

---

## 한국어

내가 쓴 글을 장면·페르소나·캐릭터·로어북을 참고해서 다른 언어의 자연스러운 RP 대사로 옮겨 주는 실리태번 확장이에요. AI에게 직접 번역을 부탁할 때처럼요.

### 하는 일

- **떠 있는 버튼 하나.** 내 언어로 쓰고 ❝ 버튼을 누르면, 번역한 글이 입력칸에 들어가요. 설정하면 바로 보낼 수도 있어요.
  - 버튼은 끌어서 원하는 곳으로 옮길 수 있고, 입력줄은 가리지 않아요.
  - 설정에서 입력줄 안(왼쪽)에 넣을 수도 있어요.
- **방식 세 가지와 자동.**
  - **번역**: 쓴 말을 살려서 자연스러운 대사로 옮겨요.
  - **통역**: 오타·띄어쓰기 없음·"좀 더 극적으로" 같은 메모가 섞여도 뜻을 알아듣고 완성된 문장으로 써요. 쓰지 않은 내용은 넣지 않아요.
  - **교정**: 대상 언어로 직접 쓴 글을 다듬어요. 강도는 *최소*(확실히 틀린 곳만), *보통*(원어민이 확실히 이상하게 느끼는 곳까지), *자연스럽게*(원어민이 쓴 것처럼) 중에서 골라요. 섞어 쓴 내 언어 부분은 뜻을 살려 옮겨요. 글 전체를 내 언어로 썼으면 교정 대신 자동일 때 쓸 방식(번역·통역)으로 옮겨요. `::`로 하려던 말을 적으면("기다려 달라고 부탁하기") 단어를 더 넣어서라도 그 뜻이 드러나게 고쳐요. 강도가 말투·메모보다 먼저예요. 말투·메모는 고치는 부분에만 쓰고, *자연스럽게*일 때만 전체에 써요.
  - **공부 모드**(기본 꺼짐): 고친 곳마다 짧은 이유를 보여 줘요(🔴 틀림 · 🟡 어색함 · ⚪ 취향 · ⚠ 뜻이 바뀔 수 있음). 고치지 않은 말 중 생각보다 무례하게·차갑게·딱딱하게 들리거나 잘 안 쓰는 말이면 💬 말투 주의로 최대 두 개까지 알려 줘요. 교정이 끝나면 창이 바로 열려요. 채팅에는 고친 문장만 들어가요. 답이 길어져서 답 길이를 넉넉하게 잡아요.
  - **복습 노트**: 교정 결과를 보내면 🔴 틀림 · 🟡 어색함으로 고친 곳과 💬 말투 주의를 앞뒤 문장과 함께 모아 둬요(공부 모드였으면 이유도). 내 언어로 쓴 부분을 옮긴 곳과 따옴표만 바뀐 곳은 빼요. 같은 고침은 한 줄로 모아 횟수만 늘려요. 빠른 설정 → 복습 노트에서 분류·언어별로 보고, 글 파일로 내보내거나 비울 수 있어요. 최대 200개, 넘으면 오래된 것부터 지워요. 실리태번 서버에 파일(사용자 파일의 `inOtherWords-review-notes.json`)로 저장해서 폰과 PC가 같은 목록을 봐요.
  - **원문 표시**(기본 꺼짐, 빠른 설정 → 화면): 번역해서 보낸 내 메시지 아래에 번역 전 글을 작은 회색 줄로, 또는 접어서("원문 보기 ▸") 보여 줘요. AI에게는 보내지 않아요. 채팅 파일의 메시지 안에 같이 저장돼서 폰·PC 둘 다 보이고, 메시지를 지우면 같이 지워져요. 조금 고쳐서 보낸 글, 보낸 뒤 고친 메시지에는 표시가 붙어요. 교정한 글의 고치기 전 글은 따로 켜는 스위치예요. 입력을 번역하는 다른 확장을 같이 켜면 두 번 번역되니 꺼 주세요.
  - **자동**(새로 설치하면 기본): 대상 언어가 아닌 글은 고른 방식으로 옮기고, 대상 언어로 쓴 글은 교정해요.
- **일회성 지시.** 줄 끝에 `::`와 지시를 쓰면(*부채를 접고 다가가 :: 더 장난스럽게*) 그 글에만 쓰고 결과에서는 빼요. 번역 후 확인창에서 지시를 적고 다시 번역할 수도 있어요.
- **장면을 알고 옮겨요.** 번역할 때마다 이런 것을 참고할 수 있어요.
  - **페르소나 시트**: 기본 3,000자까지 보내요. 시트가 길면 **페르소나 요약**을 만들어 두면 요약을 대신 보내요.
  - **캐릭터 요약**: 한 번 만들어 두고 고칠 수 있어요. 요약이 없으면 카드를 같은 길이까지 써요.
  - 요약 대신 **시트 불러오기**를 누르면 시트 그대로 요약 칸에 들어가서 직접 다듬을 수 있어요. 나중에 시트를 고치면 메모 화면에 알려 줘요. 캐릭터 이름을 바꿔도 요약·메모가 따라가요.
  - 길이는 확장 설정 **요약이 없을 때 넣을 시트 길이**에서 바꿀 수 있어요(0 = 제한 없음).
  - **로어북·번역 노트**: 키워드가 내 글이나 최근 대화에 나온 것만, 정한 개수까지 넣어요.
  - **최근 대화**: 상태창·인포블록은 빼고 넣어요.
- **내 말투를 살려요.** 필요하면 의역하되 감정 강도는 그대로 두고, 원문에 없는 행동이나 감정은 넣지 않아요. 노트를 보고 물건·능력이 실제로 움직이는 방식에 맞는 동사를 골라요.
- **메모와 말투 프리셋.**
  - **페르소나 메모**: 페르소나마다 하나씩 두고, 지금 쓰는 페르소나의 메모가 들어가요. 말투·호칭·자주 쓰는 말을 적어요. 요약을 써도 메모는 함께 들어가요.
  - **캐릭터 메모**: 캐릭터마다 하나씩, 그 캐릭터와 이야기할 때만 쓰는 것을 적어요(예: *이 캐릭터에게는 존댓말*).
  - **말투 프리셋**: 이름 붙인 말투(예: *차분하게*, *장난스럽게*)를 만들어 두고 빠른 설정이나 번역 후 확인창에서 장면마다 바꿔요. 고른 말투는 방마다 따로 기억하고, 아직 안 고른 방은 '없음'으로 시작해요(이름을 바꾸거나 분기한 채팅은 새 방으로 봐요). 빠른 설정에서 바로 새 말투를 만들거나(＋) 지금 말투를 고칠(✎) 수도 있어요. 처음 설치하면 기본 말투 일곱 개(차분하게·장난스럽게·다정하게·무뚝뚝하게·날카롭게·정중하게·불량하게)가 들어 있어요. 마음대로 고치거나 지워도 되고, **기본 말투 넣기**를 누르면 빠진 것만 다시 넣어요.
  - 페르소나 시트에 내 캐릭터의 말투가 적혀 있으면 기본으로 그 말투를 따라요.
  - 순서: 시트의 말투 → 내가 실제로 쓴 글의 말투 → 추가 지시(모든 채팅) → 페르소나 메모 → 캐릭터 메모 → 말투 프리셋 → `::` 지시. 뒤쪽이 이겨요.
  - 빠른 설정에서 **고치기**를 누르면 창 안에서 페르소나·캐릭터의 요약과 메모를 바로 고칠 수 있어요. 쓰는 대로 저장되고, 이름을 누르면 접고 펼 수 있어요.
- **번역 노트.** 용어가 무엇이고 어떻게 쓰는지 적어 두고 키워드를 달아 두면, 키워드가 나올 때 참고해요.
  - 예: *펼칠 때 탁 소리가 나고 휙 접어 휘두르는 부채*.
- **무엇을 참고했는지 보여 줘요.** 번역이 끝나고 버튼을 다시 누르면 참고한 것과 대략의 토큰 수가 나와요. 거기서 이번 글만 방식을 바꾸거나 지시를 더해서 **다시 번역**하고, **되돌리기**(원문으로), **보낸 내용**을 누를 수 있어요.
- **안전하게 작동해요.**
  - 따로 하는 AI 호출이라서 RP 프롬프트에는 아무것도 넣지 않아요. RP 프리셋과 지시 템플릿도 섞지 않아요.
  - 번역 중에 채팅방이 바뀌거나 입력칸을 고치면 결과를 버려요.
  - 이런 답은 버리고 원문을 그대로 둬요: 빈 답, 원래 언어가 남은 답, 생각 과정이 섞인 답, 중간에 끊긴 답, 이야기를 이어 쓴 답.
  - 번역 중에 버튼을 누르면 취소돼요.
- **그룹 채팅**: 지금은 페르소나와 최근 대화만 참고해요. 캐릭터 요약과 로어북은 나중에 넣을게요.
- **영어·한국어 화면**: 처음에는 실리태번 언어 설정을 따라가요.

### 설치

1. 실리태번 → 확장 → **Install extension**을 눌러요.
2. `https://github.com/Near7707/In-Other-Words`를 붙여 넣고 설치해요.
3. 기본 확장 **Connection Manager**가 켜져 있고 연결 프로필이 하나 이상 있어야 해요.
4. 확장 설정에서 **In Other Words**를 열고 **연결 프로필**과 **대상 언어**를 골라요.

### 쓰는 법

- ❝ 버튼을 **누르면** 번역해요.
- **끌면** 버튼을 옮겨요.
- **번역 중**에 다시 누르면 취소돼요.
- **번역 후**(초록 점)에 누르면 참고한 것·방식 바꾸기·이번만 지시·다시 번역·되돌리기가 나와요.
- 버튼의 작은 글자는 고정 방식이에요: **번** = 번역, **통** = 통역, **✎** = 교정. 글자가 없으면 자동이에요.
- 통역과 공부 모드 교정은 바로 보내기로 설정해도 입력칸에 먼저 넣어요.
- **대사 따옴표** 설정: 그대로(모델이 쓴 대로) / 원문 따라(내 글에 따옴표가 없으면 결과 전체를 감싼 따옴표를 벗김) / 늘 "…"(따옴표나 *행동*이 없는 한 줄 결과를 감쌈). 번역·통역에만 써요.
- 버튼 위치는 폰과 넓은 화면(PC)이 따로 기억해요.
- **길게 누르면**(PC는 오른쪽 클릭) 빠른 설정이 열려요. **마법봉 메뉴 → In Other Words**에서도 열 수 있어서, 버튼을 숨겨도 괜찮아요. 전체 설정은 확장 설정에 있어요.
- 빠른 설정 맨 위 **지난 결과 보기**로 마지막 번역·교정을 고친 곳까지 다시 열 수 있어요(보낸 뒤에도, 새로고침한 뒤에도). 다시 번역·원문 넣기는 원래 채팅방에서, 입력칸이 비어 있을 때 쓸 수 있어요. 마지막 하나만 이 기기에 기억해요(서버에는 저장하지 않아요). 보낸 내용은 새로고침하기 전까지만 남아요.

### 참고

- 키워드는 글에 적힌 모양 그대로 찾아요. 문장에 실제로 나오는 모양으로 적어 주세요. 한 글자 키워드는 거의 모든 문장에 걸려요.
- 생각 과정을 출력하는 모델은 답에 그 내용이 섞일 수 있어요. 그러면 결과를 버리고 원문을 그대로 둬요.
- 입력을 자동으로 번역하는 다른 확장이나 실리태번 기본 채팅 번역이 켜져 있으면 두 번 번역될 수 있어요. 그런 설정을 발견하면 알려 줘요.
- `::` 대신 다른 기호를 확장 설정에서 고를 수 있어요. RP 글·매크로에서 쓰는 기호(`//`, `;;`, `!!`, `~~`, `#`, `{{ }}` 등)는 쓸 수 없어요.
- 다음에 나올 것: 그룹 채팅 캐릭터 요약.
