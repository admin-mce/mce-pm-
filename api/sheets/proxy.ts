import {
  handleSheetsProxyRequest,
  type BackendRequest,
  type BackendResponse,
} from '../../lib/sheetsBackend.ts';

export default async function handler(req: BackendRequest, res: BackendResponse): Promise<void> {
  await handleSheetsProxyRequest(req, res);
}
