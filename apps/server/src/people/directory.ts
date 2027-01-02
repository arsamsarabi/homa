// HOMA_PRIVATE_DIRECTORY, set once at start. Apart from HOMA_BILLING, which the hosted app may turn off.
let restricted = false;

export const setPrivateDirectory = (on: boolean): void => {
  restricted = on;
};
export const directoryIsPrivate = (): boolean => restricted;
