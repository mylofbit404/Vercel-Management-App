export function validateProjectName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 1) return 'Project name is required.';
  if (trimmed.length > 100) return 'Project name must be 100 characters or fewer.';
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(trimmed)) return 'Use letters, numbers, dots, dashes, or underscores; start with a letter or number.';
  return null;
}

export function validateToken(token: string): string | null {
  const trimmed = token.trim();
  if (trimmed.length < 8) return 'API key looks too short.';
  if (/\s/.test(trimmed)) return 'API key must not contain whitespace.';
  return null;
}

export function validateUsername(username: string): string | null {
  if (username.trim().length < 1) return 'Username is required.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 1) return 'Password is required.';
  return null;
}

export function validateRepo(repo: string): string | null {
  const trimmed = repo.trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) return 'Repository must be owner/name.';
  return null;
}

export function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}
