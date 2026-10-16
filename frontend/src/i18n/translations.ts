export type Language = 'es' | 'en';

export interface AppTranslations {
  readonly app: {
    readonly title: string;
    readonly subtitle: string;
    readonly footer: string;
    readonly noSizeLimits: string;
  };
  readonly theme: {
    readonly light: string;
    readonly dark: string;
    readonly toggleAria: string;
  };
  readonly language: {
    readonly selectAria: string;
    readonly es: string;
    readonly en: string;
  };
  readonly identity: {
    readonly title: string;
    readonly description: string;
    readonly copyButton: string;
    readonly copiedTooltip: string;
    readonly connectingWs: string;
  };
  readonly connect: {
    readonly title: string;
    readonly description: string;
    readonly inputPlaceholder: string;
    readonly submitButton: string;
    readonly callingStatus: string;
    readonly cancelButton: string;
  };
  readonly connected: {
    readonly statusLabel: string;
    readonly disconnectButton: string;
  };
  readonly incoming: {
    readonly badge: string;
    readonly timeJustNow: string;
    readonly wantsToConnect: string;
    readonly acceptButton: string;
    readonly rejectButton: string;
  };
  readonly files: {
    readonly title: string;
    readonly description: string;
    readonly countSingular: string;
    readonly countPlural: string;
    readonly dropzoneTitle: string;
    readonly dropzoneBrowse: string;
    readonly dropzoneHint: string;
    readonly clearList: string;
    readonly sendButton: string;
    readonly removeFileAria: string;
  };
}

export type TranslationStructure = AppTranslations;

export const translations: Record<Language, AppTranslations> = {
  es: {
    app: {
      title: 'P2P Transfer',
      subtitle: 'Transferencia directa entre pares sin nube',
      footer: 'P2P File Transfer · Cifrado WebRTC punto a punto',
      noSizeLimits: 'Sin límites de tamaño',
    },
    theme: {
      light: 'Modo claro',
      dark: 'Modo oscuro',
      toggleAria: 'Cambiar modo claro / oscuro',
    },
    language: {
      selectAria: 'Seleccionar idioma',
      es: 'Español',
      en: 'English',
    },
    identity: {
      title: 'Tu nombre asignado',
      description: 'Comparte este nombre con quien desee conectarse contigo.',
      copyButton: 'Copiar nombre',
      copiedTooltip: '¡Copiado!',
      connectingWs: 'Obteniendo identidad...',
    },
    connect: {
      title: 'Conectar con un usuario',
      description: 'Ingresa el nombre del receptor para solicitar la transferencia directa.',
      inputPlaceholder: 'Ej: Swift Panda#8312',
      submitButton: 'Solicitar conexión',
      callingStatus: 'Esperando que acepte...',
      cancelButton: 'Cancelar',
    },
    connected: {
      statusLabel: 'Conectado con',
      disconnectButton: 'Desconectar',
    },
    incoming: {
      badge: 'Solicitud entrante',
      timeJustNow: 'Ahora',
      wantsToConnect: 'Desea iniciar una conexión de transferencia directa contigo.',
      acceptButton: 'Aceptar',
      rejectButton: 'Rechazar',
    },
    files: {
      title: 'Archivos a transferir',
      description: 'Arrastra o agrega archivos; la lista se expande dinámicamente.',
      countSingular: 'archivo',
      countPlural: 'archivos',
      dropzoneTitle: 'Arrastra y suelta tus archivos aquí, o',
      dropzoneBrowse: 'explora',
      dropzoneHint: 'Cualquier tamaño y formato. Envío punto a punto cifrado.',
      clearList: 'Limpiar lista',
      sendButton: 'Enviar archivos',
      removeFileAria: 'Quitar archivo',
    },
  },
  en: {
    app: {
      title: 'P2P Transfer',
      subtitle: 'Direct peer-to-peer transfer without cloud storage',
      footer: 'P2P File Transfer · End-to-end WebRTC encryption',
      noSizeLimits: 'No size limits',
    },
    theme: {
      light: 'Light mode',
      dark: 'Dark mode',
      toggleAria: 'Toggle light / dark mode',
    },
    language: {
      selectAria: 'Select language',
      es: 'Español',
      en: 'English',
    },
    identity: {
      title: 'Your Assigned Name',
      description: 'Share this name with anyone who wants to connect with you.',
      copyButton: 'Copy name',
      copiedTooltip: 'Copied!',
      connectingWs: 'Assigning identity...',
    },
    connect: {
      title: 'Connect with a Peer',
      description: 'Enter the receiver name to request a direct transfer connection.',
      inputPlaceholder: 'e.g. Swift Panda#8312',
      submitButton: 'Request Connection',
      callingStatus: 'Waiting for acceptance...',
      cancelButton: 'Cancel',
    },
    connected: {
      statusLabel: 'Connected with',
      disconnectButton: 'Disconnect',
    },
    incoming: {
      badge: 'Incoming Request',
      timeJustNow: 'Just now',
      wantsToConnect: 'Wants to establish a direct transfer connection with you.',
      acceptButton: 'Accept',
      rejectButton: 'Decline',
    },
    files: {
      title: 'Files to Transfer',
      description: 'Drag or add files; the list expands dynamically.',
      countSingular: 'file',
      countPlural: 'files',
      dropzoneTitle: 'Drag and drop your files here, or',
      dropzoneBrowse: 'browse',
      dropzoneHint: 'Any file size and format. Encrypted peer-to-peer streaming.',
      clearList: 'Clear list',
      sendButton: 'Send files',
      removeFileAria: 'Remove file',
    },
  },
};
