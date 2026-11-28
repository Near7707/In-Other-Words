# In Other Words

A SillyTavern extension that turns what you type into natural roleplay lines in another language — using the scene, your persona, the character and your lorebook, the way you would if you asked an AI to translate it for you by hand.

[한국어 설명은 아래에 있어요.](#한국어)

## What it does

- **One floating button.** Write in your language, tap the ❝ button, and the translated line goes into the input box (or is sent right away, if you choose). Drag the button anywhere; it never covers the input bar. You can also put it in the input bar instead.
- **Knows the scene.** Each translation can use:
  - your **persona sheet** (in full),
  - a short **character summary** (made once, editable; the start of the card is used until you make one),
  - **lorebook entries and translation notes** whose keywords appear in your text or the recent turns (only the matching ones, up to a limit),
  - the **recent turns** of the chat, with status/info blocks removed.
- **Keeps your voice.** It paraphrases where needed, keeps the emotional intensity as written, and never adds actions or feelings that are not in your text. It picks verbs that fit how an object or ability actually moves, based on your notes.
- **Translation notes.** Describe what a term is and how it is used (e.g. *a folding fan that is snapped open and flicked shut*), with keywords. When a keyword shows up, the note is used.
- **Shows what it used.** After a translation, tap the button again to see what was used and roughly how many tokens were sent. From there: **Redo**, **Undo** (back to your original), **Sent prompt**.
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
- **After translating** (green dot), tap to see what was used, redo, or undo.
- **Long-press** (or right-click on PC) for quick settings. You can also open them from the **wand menu → In Other Words settings**, even when the button is hidden. All settings are in the Extensions panel.

## Settings

| Setting | What it does |
|---|---|
| Target language | The language to write in. Pick one, or type another. |
| Connection profile | The model used for translation. |
| After translating | Put the result in the input box, or send it right away. |
| Persona / character summary / lorebook / notes | Turn each kind of reference on or off. |
| Recent turns | How many recent exchanges to include (0–10). |
| Lorebook & notes max | How many matching entries to include. Notes come first. |
| Character summary | Make, edit or remake the short version of the current character. |
| Translation notes | Name, target-language term, what it is, how it is used, keywords. |
| Phrases to avoid / extra instructions | Wording rules sent with every translation. |
| Button position | Floating (drag to move) or in the input bar (left). Reset puts it back above the input bar. |
| Language | Interface language: Auto (SillyTavern) / English / 한국어. |

### Tips

- Keywords match text as written. Use the forms that actually appear in your sentences. Very short keywords (one letter) match almost everything.
- Models that print their thinking may mix it into the reply. If that happens, the result is rejected and your text is kept.

## Notes

- Needs a recent SillyTavern (latest release or staging) with the built-in Connection Manager.
- Another extension or SillyTavern's own Chat Translation set to translate your input automatically can translate the message a second time. In Other Words shows a warning if it notices this.
- Coming later: interpret mode (rough notes → full line), one-off instructions with `::`, auto mode, correction & study mode, review notes, character summaries in group chats.

## License

AGPL-3.0

---

## 한국어

내가 쓴 글을 장면·페르소나·캐릭터·로어북을 참고해서 다른 언어의 자연스러운 RP 대사로 옮겨 주는 실리태번 확장이에요. AI에게 직접 번역을 부탁할 때처럼요.

### 하는 일

- **떠 있는 버튼 하나.** 내 언어로 쓰고 ❝ 버튼을 누르면, 번역한 글이 입력칸에 들어가요. 설정하면 바로 보낼 수도 있어요.
  - 버튼은 끌어서 원하는 곳으로 옮길 수 있고, 입력줄은 가리지 않아요.
  - 설정에서 입력줄 안(왼쪽)에 넣을 수도 있어요.
- **장면을 알고 옮겨요.** 번역할 때마다 이런 것을 참고할 수 있어요.
  - **페르소나 시트**: 전체를 보내요.
  - **캐릭터 요약**: 한 번 만들어 두고 고칠 수 있어요. 요약이 없으면 카드 앞부분을 써요.
  - **로어북·번역 노트**: 키워드가 내 글이나 최근 대화에 나온 것만, 정한 개수까지 넣어요.
  - **최근 대화**: 상태창·인포블록은 빼고 넣어요.
- **내 말투를 살려요.** 필요하면 의역하되 감정 강도는 그대로 두고, 원문에 없는 행동이나 감정은 넣지 않아요. 노트를 보고 물건·능력이 실제로 움직이는 방식에 맞는 동사를 골라요.
- **번역 노트.** 용어가 무엇이고 어떻게 쓰는지 적어 두고 키워드를 달아 두면, 키워드가 나올 때 참고해요.
  - 예: *펼칠 때 탁 소리가 나고 휙 접어 휘두르는 부채*.
- **무엇을 참고했는지 보여 줘요.** 번역이 끝나고 버튼을 다시 누르면 참고한 것과 대략의 토큰 수가 나와요. 거기서 **다시 번역**, **되돌리기**(원문으로), **보낸 내용**을 누를 수 있어요.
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
- **번역 후**(초록 점)에 누르면 참고한 것·다시 번역·되돌리기가 나와요.
- **길게 누르면**(PC는 오른쪽 클릭) 빠른 설정이 열려요. **마법봉 메뉴 → In Other Words 설정**에서도 열 수 있어서, 버튼을 숨겨도 괜찮아요. 전체 설정은 확장 설정에 있어요.

### 참고

- 키워드는 글에 적힌 모양 그대로 찾아요. 문장에 실제로 나오는 모양으로 적어 주세요. 한 글자 키워드는 거의 모든 문장에 걸려요.
- 생각 과정을 출력하는 모델은 답에 그 내용이 섞일 수 있어요. 그러면 결과를 버리고 원문을 그대로 둬요.
- 입력을 자동으로 번역하는 다른 확장이나 실리태번 기본 채팅 번역이 켜져 있으면 두 번 번역될 수 있어요. 그런 설정을 발견하면 알려 줘요.
- 다음에 나올 것: 통역 방식(두서없이 쓴 글 → 장면 문장), `::` 일회성 지시, 자동 방식, 교정·공부 모드, 복습 노트, 그룹 채팅 캐릭터 요약.
