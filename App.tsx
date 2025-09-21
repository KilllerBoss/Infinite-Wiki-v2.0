/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { streamDefinition, generateAsciiArt, AsciiArtData, initializeAi } from './services/geminiService';
import ContentDisplay from './components/ContentDisplay';
import SearchBar from './components/SearchBar';
import LoadingSkeleton from './components/LoadingSkeleton';
import AsciiArtDisplay from './components/AsciiArtDisplay';

// --- Start of ApiKeyModal Component ---
// Defined here to work within existing file structure.
interface ApiKeyModalProps {
  onClose: () => void;
  onSave: (key: string) => void;
  currentKey: string;
}

const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ onClose, onSave, currentKey }) => {
  const [inputValue, setInputValue] = useState(currentKey);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEscape);
    
    // Focus the input field when the modal opens
    inputRef.current?.focus();

    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSave(inputValue);
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Schließen">&times;</button>
        <h3 id="modal-title" style={{ marginTop: 0, fontWeight: 'bold' }}>API-Schlüssel konfigurieren</h3>
        <p>
          Geben Sie Ihren Gemini-API-Schlüssel ein, um die Anwendung zu verwenden. Ihr Schlüssel wird nur in Ihrem Browser gespeichert.
        </p>
        <form onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            type="password"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Geben Sie Ihren API-Schlüssel hier ein"
            className="api-key-input"
            aria-label="Gemini API-Schlüssel"
          />
          <button type="submit" className="api-key-save-button">
            Speichern
          </button>
        </form>
      </div>
    </div>
  );
};
// --- End of ApiKeyModal Component ---

// A curated list of words for the random button, related to genetics, math, and German law.
const PREDEFINED_WORDS = [
  // Genetik / Gentechnik
  'Gen', 'DNA', 'RNA', 'Chromosom', 'Allel', 'Mutation', 'Klonen', 'CRISPR', 'Genom', 'Phänotyp', 'Genotyp', 'Meiose', 'Mitose', 'Polymerase-Kettenreaktion', 'Sequenzierung', 'Transgen', 'Epigenetik', 'Doppelhelix', 'Nukleotid', 'Gentherapie',
  
  // Mathematik
  'Algorithmus', 'Integral', 'Differential', 'Matrix', 'Vektor', 'Wahrscheinlichkeit', 'Statistik', 'Geometrie', 'Algebra', 'Topologie', 'Fraktal', 'Primzahl', 'Unendlichkeit', 'Pi', 'Eulersche Zahl', 'Satz des Pythagoras', 'Fibonacci-Folge', 'Goldener Schnitt', 'Logarithmus', 'Komplexe Zahl',

  // Deutsche Gesetze
  'Grundgesetz', 'Bürgerliches Gesetzbuch', 'Strafgesetzbuch', 'Verwaltungsakt', 'Rechtsfähigkeit', 'Geschäftsfähigkeit', 'Willenserklärung', 'Vertrag', 'Schuldverhältnis', 'Eigentum', 'Besitz', 'Deliktsrecht', 'Verjährung', 'Grundrecht', 'Gewaltenteilung', 'Rechtsstaat', 'Bundesverfassungsgericht', 'Normenkontrolle', 'Legalitätsprinzip', 'Unschuldsvermutung'
];
const UNIQUE_WORDS = [...new Set(PREDEFINED_WORDS)];


/**
 * Creates a simple ASCII art bounding box as a fallback.
 * @param topic The text to display inside the box.
 * @returns An AsciiArtData object with the generated art.
 */
const createFallbackArt = (topic: string): AsciiArtData => {
  const displayableTopic = topic.length > 20 ? topic.substring(0, 17) + '...' : topic;
  const paddedTopic = ` ${displayableTopic} `;
  const topBorder = `┌${'─'.repeat(paddedTopic.length)}┐`;
  const middle = `│${paddedTopic}│`;
  const bottomBorder = `└${'─'.repeat(paddedTopic.length)}┘`;
  return {
    art: `${topBorder}\n${middle}\n${bottomBorder}`
  };
};

const App: React.FC = () => {
  const [currentTopic, setCurrentTopic] = useState<string>('Hypertext');
  const [content, setContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [asciiArt, setAsciiArt] = useState<AsciiArtData | null>(null);
  const [generationTime, setGenerationTime] = useState<number | null>(null);
  const [isFooterVisible, setIsFooterVisible] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const lastScrollY = useRef(0);

  // Load API Key from localStorage on initial render
  useEffect(() => {
    const savedKey = localStorage.getItem('gemini-api-key');
    if (savedKey) {
      setApiKey(savedKey);
      initializeAi(savedKey);
    }
  }, []);

  const isApiKeyMissing = !apiKey;

  useEffect(() => {
    if (!apiKey) {
      setIsLoading(false);
      setContent('');
      setError('API-Schlüssel fehlt. Klicken Sie oben auf "INFINITE WIKI", um Ihren Schlüssel einzurichten.');
      setAsciiArt(createFallbackArt('API Key?'));
      setGenerationTime(null);
      return;
    }
    
    if (!currentTopic) return;

    let isCancelled = false;

    const fetchContentAndArt = async () => {
      // Set initial state for a clean page load
      setIsLoading(true);
      setError(null);
      setContent(''); // Clear previous content immediately
      setAsciiArt(null);
      setGenerationTime(null);
      const startTime = performance.now();

      // Kick off ASCII art generation, but don't wait for it.
      // It will appear when it's ready, without blocking the definition.
      generateAsciiArt(currentTopic)
        .then(art => {
          if (!isCancelled) {
            setAsciiArt(art);
          }
        })
        .catch(err => {
          if (!isCancelled) {
            console.error("Failed to generate ASCII art:", err);
            // Generate a simple fallback ASCII art box on failure
            const fallbackArt = createFallbackArt(currentTopic);
            setAsciiArt(fallbackArt);
          }
        });

      let accumulatedContent = '';
      try {
        for await (const chunk of streamDefinition(currentTopic)) {
          if (isCancelled) break;
          
          if (chunk.startsWith('Error:') || chunk.startsWith('Fehler:')) {
            throw new Error(chunk);
          }
          accumulatedContent += chunk;
          if (!isCancelled) {
            setContent(accumulatedContent);
          }
        }
      } catch (e: unknown) {
        if (!isCancelled) {
          const errorMessage = e instanceof Error ? e.message : 'Ein unbekannter Fehler ist aufgetreten';
          setError(errorMessage);
          setContent(''); // Ensure content is clear on error
          console.error(e);
        }
      } finally {
        if (!isCancelled) {
          const endTime = performance.now();
          setGenerationTime(endTime - startTime);
          setIsLoading(false);
        }
      }
    };

    fetchContentAndArt();
    
    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTopic, apiKey]);

  useEffect(() => {
    const SCROLL_THRESHOLD = 10; // Pixels
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      
      if (Math.abs(currentScrollY - lastScrollY.current) < SCROLL_THRESHOLD) {
        return; // Not enough scroll to trigger a change
      }

      if (currentScrollY > lastScrollY.current) {
        // Scrolling down
        setIsFooterVisible(false);
      } else {
        // Scrolling up
        setIsFooterVisible(true);
      }
      
      // update last scroll position
      lastScrollY.current = currentScrollY <= 0 ? 0 : currentScrollY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const handleWordClick = useCallback((word: string) => {
    const newTopic = word.trim();
    if (newTopic && newTopic.toLowerCase() !== currentTopic.toLowerCase()) {
      setCurrentTopic(newTopic);
    }
  }, [currentTopic]);

  const handleSearch = useCallback((topic: string) => {
    const newTopic = topic.trim();
    if (newTopic && newTopic.toLowerCase() !== currentTopic.toLowerCase()) {
      setCurrentTopic(newTopic);
    }
  }, [currentTopic]);

  const handleRandom = useCallback(() => {
    setIsLoading(true); // Disable UI immediately
    setError(null);
    setContent('');
    setAsciiArt(null);

    const randomIndex = Math.floor(Math.random() * UNIQUE_WORDS.length);
    const randomWord = UNIQUE_WORDS[randomIndex];

    // Prevent picking the same word twice in a row
    if (randomWord.toLowerCase() === currentTopic.toLowerCase()) {
      const nextIndex = (randomIndex + 1) % UNIQUE_WORDS.length;
      setCurrentTopic(UNIQUE_WORDS[nextIndex]);
    } else {
      setCurrentTopic(randomWord);
    }
  }, [currentTopic]);

  const handleHeaderClick = useCallback(() => {
    setIsApiKeyModalOpen(true);
  }, []);

  const handleSaveApiKey = (newKey: string) => {
    const trimmedKey = newKey.trim();
    if (trimmedKey) {
      localStorage.setItem('gemini-api-key', trimmedKey);
      setApiKey(trimmedKey);
      initializeAi(trimmedKey);
    } else {
      localStorage.removeItem('gemini-api-key');
      setApiKey('');
      initializeAi(''); // Clear the AI instance
    }
    setIsApiKeyModalOpen(false);
  };

  return (
    <div>
      {isApiKeyModalOpen && <ApiKeyModal onClose={() => setIsApiKeyModalOpen(false)} onSave={handleSaveApiKey} currentKey={apiKey} />}

      <SearchBar onSearch={handleSearch} onRandom={handleRandom} isLoading={isLoading || isApiKeyMissing} />
      
      <header style={{ textAlign: 'center', marginBottom: '2rem' }}>
        <h1
          style={{ letterSpacing: '0.2em', textTransform: 'uppercase' }}
          className="header-clickable"
          onClick={handleHeaderClick}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleHeaderClick(); } }}
          role="button"
          tabIndex={0}
          aria-label="Infinite Wiki. Klicken, um den API-Schlüssel zu konfigurieren."
        >
          INFINITE WIKI
        </h1>
        <AsciiArtDisplay artData={asciiArt} topic={currentTopic} />
      </header>
      
      <main>
        <div>
          <h2 style={{ marginBottom: '2rem', textTransform: 'capitalize' }}>
            {currentTopic}
          </h2>

          {error && (
            <div style={{ border: '1px solid #cc0000', padding: '1rem', color: '#cc0000' }}>
              <p style={{ margin: 0 }}>Ein Fehler ist aufgetreten</p>
              <p style={{ marginTop: '0.5rem', margin: 0 }}>{error}</p>
            </div>
          )}
          
          {/* Show skeleton loader when loading and no content is yet available */}
          {isLoading && content.length === 0 && !error && (
            <LoadingSkeleton />
          )}

          {/* Show content as it streams or when it's interactive */}
          {content.length > 0 && !error && (
             <ContentDisplay 
               content={content} 
               isLoading={isLoading} 
               onWordClick={handleWordClick} 
             />
          )}

          {/* Show empty state if fetch completes with no content and is not loading */}
          {!isLoading && !error && content.length === 0 && (
            <div style={{ color: '#888', padding: '2rem 0' }}>
              <p>Inhalt konnte nicht generiert werden.</p>
            </div>
          )}
        </div>
      </main>

      <footer className={`sticky-footer ${isFooterVisible ? '' : 'hidden'}`}>
        <p className="footer-text" style={{ margin: 0 }}>
          Infinite Wiki von Rudolf Bewer · Generiert von Gemini 2.5 Flash
          {generationTime && ` · ${Math.round(generationTime)}ms`}
        </p>
      </footer>
    </div>
  );
};

export default App;
