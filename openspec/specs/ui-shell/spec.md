# ui-shell Specification

## Purpose
Present identity, pairing and transfers to the user.

## Requirements

### Requirement: Two languages
The interface SHALL be available in Spanish and English, detect the browser language, offer a language selector and remember the user's choice. The document `lang` SHALL follow the active language. Errors SHALL be stored as codes and translated when shown, so they follow language changes.

#### Scenario: Language changed
- **WHEN** the user switches language and reloads
- **THEN** the chosen language is kept

### Requirement: Prompts for incoming actions
Incoming pairing requests and file offers SHALL require an explicit accept or decline.

#### Scenario: File offer
- **WHEN** an offer arrives
- **THEN** a prompt shows the sender's alias, file names, total size and whether files go to disk or memory, including that only the first file of a batch goes to disk

#### Scenario: Large file buffered in memory
- **WHEN** an offer contains a file larger than 1 GiB that will be buffered in memory
- **THEN** the prompt warns, naming each such file and its size, that the tab may run out of memory, and still allows accepting

#### Scenario: Large file streamed to disk
- **WHEN** the only file larger than 1 GiB is the first file and the browser streams it to disk
- **THEN** no memory warning is shown

#### Scenario: Requester cancels
- **WHEN** the requester cancels or disconnects while the pairing prompt is open
- **THEN** the prompt closes and the user sees that the request was cancelled

### Requirement: Accessible prompts and progress
Prompts SHALL be native modal dialogs (focus contained, Esc declines). Every input SHALL have a visible label, icon-only buttons SHALL have an accessible name, progress SHALL use `<progress>`, and finished transfers and errors SHALL be announced through live regions.

#### Scenario: Keyboard user receives a pairing request
- **WHEN** a pairing request arrives
- **THEN** focus moves into the dialog and Esc declines it

### Requirement: Honest connection status
The header SHALL show a direct connection as active only when the WebRTC connection is `connected`; while paired but not yet connected it SHALL show a connecting state. A pending outgoing request SHALL be cancellable.

#### Scenario: Paired, ICE still negotiating
- **WHEN** the pair is accepted but WebRTC is not yet connected
- **THEN** the header shows "connecting" and sending files is disabled
