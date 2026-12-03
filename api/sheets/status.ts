import {
  handleSheetsStatusRequest,
  type BackendRequest,
  type BackendResponse,
} from '../../lib/sheetsBackend.ts';

export default async function handler(req: BackendRequest, res: BackendResponse): Promise<void> {
  await handleSheetsStatusRequest(req, res);
}
