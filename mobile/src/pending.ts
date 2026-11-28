import {api} from './api';
import {SX} from './native';

// Recipients who signed up after a share was created get their key here. The file key is re-sealed on this
// phone for the recipient's device key; the server only ever sees the sealed result.
export async function completePending(): Promise<number> {
  try {
    const {items} = await api('list_pending');
    let n = 0;
    for (const it of items) {
      const w = await SX.rewrap(it.owner_wrapped_key, it.public_key);
      await api('complete_key', {file_id: it.file_id, recipient_id: it.recipient_id, wrapped_key: w});
      n++;
    }
    return n;
  } catch { return 0; }
}
