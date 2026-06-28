/**
 * Native Fetch-based API Client.
 * Handles base URL, default headers, response parsing, and error normalization.
 */

export interface ApiError extends Error {
  status?: number;
  code?: string;
  details?: Record<string, string[]>;
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${BASE_URL}${endpoint}`;
  
  const headers = new Headers({
    'Content-Type': 'application/json',
    ...options.headers,
  });

  // Automatically attach auth token if stored
  const token = localStorage.getItem('auth_token');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorData: any = {};
    try {
      errorData = await response.json();
    } catch {
      // JSON parsing failed, use status text
      errorData = { message: response.statusText };
    }

    const error: ApiError = new Error(errorData.message || 'API request failed');
    error.status = response.status;
    error.code = errorData.code;
    error.details = errorData.details;
    
    // Global 401 Unauthorized handling (e.g. redirect to login)
    if (response.status === 401) {
      console.warn('Unauthorized request. Redirecting or clearing storage...');
      localStorage.removeItem('auth_token');
    }

    throw error;
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  return response.json() as Promise<T>;
}

export const apiClient = {
  get<T>(endpoint: string, options?: RequestInit): Promise<T> {
    return request<T>(endpoint, { ...options, method: 'GET' });
  },
  post<T>(endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    return request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  },
  put<T>(endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    return request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
  },
  delete<T>(endpoint: string, options?: RequestInit): Promise<T> {
    return request<T>(endpoint, { ...options, method: 'DELETE' });
  },
};
