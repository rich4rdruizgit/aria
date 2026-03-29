/**
 * ARIA — HTTP client for backend communication
 */

const BASE_URL: string = import.meta.env?.VITE_API_URL || '';

class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly body: unknown,
  ) {
    super(`API error ${status}: ${statusText}`);
    this.name = 'ApiError';
  }
}

async function request<Res>(path: string, init: RequestInit): Promise<Res> {
  const url = `${BASE_URL}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });

  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = await response.text().catch(() => null);
    }
    throw new ApiError(response.status, response.statusText, body);
  }

  // 204 No Content
  if (response.status === 204) {
    return undefined as Res;
  }

  return response.json() as Promise<Res>;
}

export const apiClient = {
  get<Res>(path: string): Promise<Res> {
    return request<Res>(path, { method: 'GET' });
  },

  post<Req, Res>(path: string, body: Req): Promise<Res> {
    return request<Res>(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  put<Req, Res>(path: string, body: Req): Promise<Res> {
    return request<Res>(path, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },
};

export { ApiError };
