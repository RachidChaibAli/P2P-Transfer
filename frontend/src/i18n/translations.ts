export type Language = 'es' | 'en';

export const LANGUAGE_NAMES: Record<Language, string> = {
  es: 'Español',
  en: 'English',
};

export interface AppTranslations {
  readonly app: {
    readonly title: string;
    readonly languageLabel: string;
    readonly p2pActive: string;
    readonly p2pConnecting: string;
    readonly notPaired: string;
  };
  readonly identity: {
    readonly title: string;
    readonly copyButton: string;
    readonly copyAriaLabel: string;
    readonly copied: string;
    readonly copyFailed: string;
    readonly connecting: string;
    readonly online: string;
    readonly offline: string;
  };
  readonly connect: {
    readonly title: string;
    readonly inputLabel: string;
    readonly inputPlaceholder: string;
    readonly submitButton: string;
    readonly waitingResponse: string;
    readonly cancelRequest: string;
    readonly connectedWith: string;
    readonly settingUpConnection: string;
    readonly disconnectButton: string;
  };
  readonly incomingPair: {
    readonly title: string;
    /** `{name}` is the requester's alias. */
    readonly body: string;
    readonly acceptButton: string;
    readonly rejectButton: string;
  };
  readonly incomingTransfer: {
    readonly title: string;
    /** `{name}` is the sender's alias. */
    readonly wantsToSendSingular: string;
    /** `{name}` is the sender's alias, `{count}` the number of files. */
    readonly wantsToSendPlural: string;
    readonly unknownSender: string;
    readonly totalSize: string;
    readonly saveToDisk: string;
    readonly saveToDiskBatch: string;
    readonly saveInMemory: string;
    /** `{files}` lists the large in-memory files as "name (size)". */
    readonly memoryWarning: string;
    readonly acceptFailed: string;
    readonly acceptButton: string;
    readonly rejectButton: string;
  };
  readonly files: {
    readonly dropzonePaired: string;
    readonly dropzoneUnpaired: string;
    readonly selectFilesButton: string;
    readonly selectedFiles: string;
    readonly totalLabel: string;
    /** `{name}` is the file name. */
    readonly removeFile: string;
    readonly sendButton: string;
    readonly sendingButton: string;
  };
  readonly transfers: {
    readonly title: string;
    readonly clearFinished: string;
    readonly sending: string;
    readonly receiving: string;
    readonly statusCompleted: string;
    readonly statusWaitingApproval: string;
    readonly statusCancelled: string;
    readonly statusFailed: string;
    /** `{done}` and `{total}` are formatted sizes. */
    readonly bytesProgress: string;
    /** `{time}` is a formatted duration. */
    readonly timeLeft: string;
    /** `{name}` is the file name. */
    readonly cancel: string;
  };
  readonly errors: {
    readonly peerDeclined: string;
    readonly peerDisconnected: string;
    readonly peerUnavailable: string;
    readonly requestCancelled: string;
    readonly invalidState: string;
    readonly notPaired: string;
    readonly invalidMessage: string;
    readonly signalingOffline: string;
    readonly p2pFailed: string;
    readonly connectionLost: string;
    readonly genericError: string;
  };
}

export const translations: Record<Language, AppTranslations> = {
  es: {
    app: {
      title: 'P2P Transfer',
      languageLabel: 'Idioma',
      p2pActive: 'Conexión directa activa',
      p2pConnecting: 'Conectando…',
      notPaired: 'Sin emparejar',
    },
    identity: {
      title: 'Tu alias',
      copyButton: 'Copiar',
      copyAriaLabel: 'Copiar tu alias',
      copied: 'Copiado',
      copyFailed: 'No se pudo copiar',
      connecting: 'Conectando al servidor…',
      online: 'En línea',
      offline: 'Sin conexión',
    },
    connect: {
      title: 'Conectar con otro dispositivo',
      inputLabel: 'Alias del otro dispositivo',
      inputPlaceholder: 'Red Strawberry#2233',
      submitButton: 'Conectar',
      waitingResponse: 'Esperando respuesta…',
      cancelRequest: 'Cancelar',
      connectedWith: 'Conectado con',
      settingUpConnection: 'Estableciendo conexión directa…',
      disconnectButton: 'Desconectar',
    },
    incomingPair: {
      title: 'Solicitud de conexión',
      body: '{name} quiere conectarse contigo.',
      acceptButton: 'Aceptar',
      rejectButton: 'Rechazar',
    },
    incomingTransfer: {
      title: 'Archivos entrantes',
      wantsToSendSingular: '{name} quiere enviarte 1 archivo.',
      wantsToSendPlural: '{name} quiere enviarte {count} archivos.',
      unknownSender: 'El otro dispositivo',
      totalSize: 'Tamaño total',
      saveToDisk: 'Se guarda directamente en disco, en la ubicación que elijas.',
      saveToDiskBatch: 'El primer archivo se guarda en disco, en la ubicación que elijas. El resto se descarga desde memoria al terminar.',
      saveInMemory: 'Este navegador guarda los archivos en memoria y los descarga al terminar. Los archivos muy grandes pueden agotar la memoria de la pestaña.',
      memoryWarning: 'Estos archivos se guardarán en memoria y pueden agotar la memoria de la pestaña, que se cerraría: {files}.',
      acceptFailed: 'No se pudo preparar el archivo de destino. Inténtalo de nuevo o rechaza la transferencia.',
      acceptButton: 'Aceptar',
      rejectButton: 'Rechazar',
    },
    files: {
      dropzonePaired: 'Arrastra archivos aquí',
      dropzoneUnpaired: 'Conecta con otro dispositivo para enviar archivos',
      selectFilesButton: 'Elegir archivos',
      selectedFiles: 'Archivos seleccionados',
      totalLabel: 'Total',
      removeFile: 'Quitar {name}',
      sendButton: 'Enviar',
      sendingButton: 'Enviando…',
    },
    transfers: {
      title: 'Transferencias',
      clearFinished: 'Quitar terminadas',
      sending: 'Enviando',
      receiving: 'Recibiendo',
      statusCompleted: 'Completado',
      statusWaitingApproval: 'Esperando aceptación',
      statusCancelled: 'Cancelado',
      statusFailed: 'Error',
      bytesProgress: '{done} de {total}',
      timeLeft: 'quedan {time}',
      cancel: 'Cancelar {name}',
    },
    errors: {
      peerDeclined: 'El otro dispositivo rechazó la solicitud.',
      peerDisconnected: 'El otro dispositivo se desconectó.',
      peerUnavailable: 'Ese alias no está conectado o ya está emparejado. Comprueba el alias.',
      requestCancelled: 'El otro dispositivo canceló la solicitud.',
      invalidState: 'Esa acción no está disponible ahora. Recarga la página si se repite.',
      notPaired: 'La conexión con el otro dispositivo ya no existe.',
      invalidMessage: 'El servidor rechazó el mensaje. Recarga la página.',
      signalingOffline: 'Sin conexión con el servidor. Se reintentará automáticamente.',
      p2pFailed: 'No se pudo establecer una conexión directa entre estas redes. Prueba con otra red, por ejemplo la misma Wi-Fi.',
      connectionLost: 'Se perdió la conexión directa con el otro dispositivo.',
      genericError: 'Algo salió mal. Recarga la página.',
    },
  },
  en: {
    app: {
      title: 'P2P Transfer',
      languageLabel: 'Language',
      p2pActive: 'Direct connection active',
      p2pConnecting: 'Connecting…',
      notPaired: 'Not paired',
    },
    identity: {
      title: 'Your alias',
      copyButton: 'Copy',
      copyAriaLabel: 'Copy your alias',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      connecting: 'Connecting to the server…',
      online: 'Online',
      offline: 'Offline',
    },
    connect: {
      title: 'Connect to another device',
      inputLabel: "Other device's alias",
      inputPlaceholder: 'Red Strawberry#2233',
      submitButton: 'Connect',
      waitingResponse: 'Waiting for response…',
      cancelRequest: 'Cancel',
      connectedWith: 'Connected to',
      settingUpConnection: 'Setting up direct connection…',
      disconnectButton: 'Disconnect',
    },
    incomingPair: {
      title: 'Connection request',
      body: '{name} wants to connect with you.',
      acceptButton: 'Accept',
      rejectButton: 'Decline',
    },
    incomingTransfer: {
      title: 'Incoming files',
      wantsToSendSingular: '{name} wants to send you 1 file.',
      wantsToSendPlural: '{name} wants to send you {count} files.',
      unknownSender: 'The other device',
      totalSize: 'Total size',
      saveToDisk: 'Saved directly to disk, at the location you choose.',
      saveToDiskBatch: 'The first file is saved to disk, at the location you choose. The rest are downloaded from memory when they finish.',
      saveInMemory: 'This browser keeps files in memory and downloads them when they finish. Very large files can exhaust the tab memory.',
      memoryWarning: 'These files will be kept in memory and can exhaust the tab memory, which would close it: {files}.',
      acceptFailed: 'Could not prepare the destination file. Try again or decline the transfer.',
      acceptButton: 'Accept',
      rejectButton: 'Decline',
    },
    files: {
      dropzonePaired: 'Drop files here',
      dropzoneUnpaired: 'Connect to another device to send files',
      selectFilesButton: 'Choose files',
      selectedFiles: 'Selected files',
      totalLabel: 'Total',
      removeFile: 'Remove {name}',
      sendButton: 'Send',
      sendingButton: 'Sending…',
    },
    transfers: {
      title: 'Transfers',
      clearFinished: 'Clear finished',
      sending: 'Sending',
      receiving: 'Receiving',
      statusCompleted: 'Completed',
      statusWaitingApproval: 'Waiting for approval',
      statusCancelled: 'Cancelled',
      statusFailed: 'Failed',
      bytesProgress: '{done} of {total}',
      timeLeft: '{time} left',
      cancel: 'Cancel {name}',
    },
    errors: {
      peerDeclined: 'The other device declined the request.',
      peerDisconnected: 'The other device disconnected.',
      peerUnavailable: 'That alias is not online or is already paired. Check the alias.',
      requestCancelled: 'The other device cancelled the request.',
      invalidState: 'That action is not available right now. Reload the page if it happens again.',
      notPaired: 'The connection to the other device no longer exists.',
      invalidMessage: 'The server rejected the message. Reload the page.',
      signalingOffline: 'No connection to the server. It will retry automatically.',
      p2pFailed: 'Could not set up a direct connection between these networks. Try another network, for example the same Wi-Fi.',
      connectionLost: 'The direct connection to the other device was lost.',
      genericError: 'Something went wrong. Reload the page.',
    },
  },
};

/** Replaces `{key}` placeholders in a translated string. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
