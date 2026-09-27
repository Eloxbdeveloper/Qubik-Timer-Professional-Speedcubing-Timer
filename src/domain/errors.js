/**
 * Jerarquía de errores de dominio.
 * La capa de aplicación lanza estos errores; la UI los traduce a mensajes.
 */

export class DomainError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends DomainError {}

export class NotFoundError extends DomainError {}

export class MaxSessionsReachedError extends DomainError {}

export class LastSessionError extends DomainError {}

export class DuplicateSessionError extends ValidationError {}
