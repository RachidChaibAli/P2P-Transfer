# storage-writer Specification

## Purpose
Persist received files, streaming to disk where the browser allows it.

## Requirements

### Requirement: Direct disk streaming
In a secure context with `showSaveFilePicker`, the first file of an offer SHALL stream to the chosen destination, pausing ingestion while more than 8 MB is queued.

#### Scenario: Slow disk
- **WHEN** queued bytes exceed 8 MB
- **THEN** `writeChunk` waits until the queue drains

### Requirement: Memory fallback
Without direct disk support, and for every file after the first in a batch, the receiver SHALL buffer in memory and trigger a browser download on completion.

#### Scenario: Browser without File System Access
- **WHEN** a file completes
- **THEN** a download with the original file name is triggered

### Requirement: Picker cancellation rejects the offer
If the user cancels the save dialog, the receiver SHALL reject the offer and SHALL NOT fall back to memory.

#### Scenario: Dialog cancelled
- **WHEN** the picker throws `AbortError`
- **THEN** `file_reject` is sent and the prompt closes

### Requirement: Destination errors keep the prompt open
If the save dialog or the destination file fails for any reason other than cancellation, the receiver SHALL keep the offer pending and show an error, so the user can retry or decline.

#### Scenario: Picker throws SecurityError
- **WHEN** `showSaveFilePicker` rejects with an error other than `AbortError`
- **THEN** the prompt stays open with an error message and no `file_reject` is sent
