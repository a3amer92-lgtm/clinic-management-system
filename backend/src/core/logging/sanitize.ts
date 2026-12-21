/**
 * Removes credentials from text that may end up in logs: userinfo of any URL
 * (postgresql://user:pass@host), and password=/pwd= style key-value pairs.
 */
export function scrubSecrets(text: string): string {
  return text
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, '$1[REDACTED]@')
    .replace(/\b(password|passwd|pwd|secret|token)=([^\s&;]+)/gi, '$1=[REDACTED]');
}
