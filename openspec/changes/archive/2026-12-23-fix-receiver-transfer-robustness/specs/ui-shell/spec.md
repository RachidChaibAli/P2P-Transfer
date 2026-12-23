# Spec Delta

## MODIFIED Requirements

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
