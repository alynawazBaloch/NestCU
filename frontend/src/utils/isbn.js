import axios from 'axios';

/**
 * Validates ISBN-10 or ISBN-13 checksum
 * @param {string} isbn 
 * @returns {boolean}
 */
export function validateISBN(isbn) {
  if (!isbn || typeof isbn !== 'string') return false;
  const clean = isbn.replace(/[-\s]/g, '').toUpperCase();
  
  if (clean.length === 10) {
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      if (clean[i] < '0' || clean[i] > '9') return false;
      sum += (10 - i) * parseInt(clean[i], 10);
    }
    const check = clean[9] === 'X' ? 10 : parseInt(clean[9], 10);
    if (isNaN(check)) return false;
    sum += check;
    return sum % 11 === 0;
  } else if (clean.length === 13) {
    let sum = 0;
    for (let i = 0; i < 13; i++) {
      if (clean[i] < '0' || clean[i] > '9') return false;
      const weight = i % 2 === 0 ? 1 : 3;
      sum += weight * parseInt(clean[i], 10);
    }
    return sum % 10 === 0;
  }
  return false;
}

/**
 * Normalizes and formats an ISBN string
 * @param {string} isbn 
 * @returns {string}
 */
export function formatISBN(isbn) {
  if (!isbn) return '';
  return isbn.replace(/[-\s]/g, '').toUpperCase();
}

/**
 * Look up book metadata from Open Library keyless API
 * @param {string} rawIsbn 
 * @returns {Promise<{title: string, author: string, coverPhoto: string|null, publishYear: string|null}>}
 */
export async function fetchBookByISBN(rawIsbn) {
  const clean = formatISBN(rawIsbn);
  if (!validateISBN(clean)) {
    throw new Error('Invalid ISBN format. Please check the digits.');
  }

  const bibKey = `ISBN:${clean}`;
  const url = `https://openlibrary.org/api/books?bibkeys=${bibKey}&format=json&jscmd=data`;

  const response = await axios.get(url, { timeout: 8000 });
  const data = response.data[bibKey];

  if (!data) {
    throw new Error('Book not found in Open Library registry.');
  }

  const title = data.title || '';
  let author = '';
  if (Array.isArray(data.authors) && data.authors.length > 0) {
    author = data.authors.map(a => a.name).join(', ');
  }

  const coverPhoto = data.cover?.large || data.cover?.medium || `https://covers.openlibrary.org/b/isbn/${clean}-L.jpg`;
  const publishYear = data.publish_date || null;

  return {
    title,
    author,
    coverPhoto,
    publishYear
  };
}
