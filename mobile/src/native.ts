import {NativeModules, requireNativeComponent} from 'react-native';

const N = NativeModules.SecureX;
export type Picked = {uri: string; name: string; size: number; mime: string; sniffed: string | null};
export const cacheDir: string = N.cacheDir;

export const SX = {
  pickFile: (kind: 'any' | 'image' = 'any'): Promise<Picked | null> => N.pickFile(kind),
  ensureDeviceKey: (): Promise<string> => N.ensureDeviceKey(),
  randomId: (): Promise<string> => N.randomId(),
  encryptAndWrap: (uri: string, out: string, pubs: string[], withKey = false): Promise<{sha256: string; size: number; wrapped: string[]; key?: string}> =>
    N.encryptAndWrap(uri, out, pubs, withKey),
  exportKey: (wrapped: string): Promise<string> => N.exportKey(wrapped),
  decryptWrapped: (inPath: string, wrapped: string, outPath: string): Promise<void> => N.decryptWrapped(inPath, wrapped, outPath),
  rewrap: (wrapped: string, newPub: string): Promise<string> => N.rewrap(wrapped, newPub),
  upload: (path: string, url: string, type: string): Promise<void> => N.upload(path, url, type),
  download: (url: string, out: string): Promise<void> => N.download(url, out),
  copyUri: (uri: string, out: string): Promise<void> => N.copyUri(uri, out),
  deleteFile: (path: string): Promise<void> => N.deleteFile(path).catch(() => {}),
  purgeCache: (): Promise<void> => N.purgeCache().catch(() => {}),
  pdfPageCount: (path: string): Promise<number> => N.pdfPageCount(path),
  pdfRenderPage: (path: string, i: number, w: number, out: string): Promise<string> => N.pdfRenderPage(path, i, w, out),
  setSecure: (on: boolean) => N.setSecure(on),
  startCaptureWatch: () => N.startCaptureWatch(),
  stopCaptureWatch: () => N.stopCaptureWatch(),
  storeGet: (k: string): Promise<string | null> => N.storeGet(k),
  storeSet: (k: string, v: string): Promise<void> => N.storeSet(k, v),
  storeRemove: (k: string): Promise<void> => N.storeRemove(k),
};
export const SecureXVideo = requireNativeComponent<{path: string; style?: any}>('SecureXVideo');
