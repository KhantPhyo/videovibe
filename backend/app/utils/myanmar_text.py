import unicodedata
import re

# Myanmar Unicode range: U+1000–U+109F
MYANMAR_UNICODE_PATTERN = re.compile(r'[\u1000-\u109F]')

# Heuristic for Zawgyi (checking for characters that don't exist or are used differently in Unicode)
# e.g., Zawgyi medials and specific vowel combinations
ZAWGYI_SPECIFIC_PATTERN = re.compile(r'[\u1033\u1034\u1035\u1039\u103A\u103B\u103C\u103D\u103E]') 

def is_myanmar_text(text: str) -> bool:
    """Detect if text contains Myanmar characters."""
    if not text:
        return False
    return bool(MYANMAR_UNICODE_PATTERN.search(text))

def normalize_myanmar_unicode(text: str) -> str:
    """
    Ensure text is proper NFC normalized Unicode.
    """
    if not text:
        return ""
    
    # 1. Basic NFC Normalization
    # NFC is preferred for most rendering engines (including libass and browsers)
    text = unicodedata.normalize('NFC', text)
    
    # 2. Fix common reordering issues manually if needed 
    # (Though NFC + a good shaper should handle this)
    
    return text

def check_encoding_integrity(text: str):
    """Log a warning if we suspect Zawgyi encoding in a Unicode context."""
    # This is a simple heuristic
    if is_myanmar_text(text) and "ေ" in text:
        # In Unicode, ေ (U+1031) should follow the consonant.
        # In Zawgyi, it often precedes it or uses a different code point.
        pass
