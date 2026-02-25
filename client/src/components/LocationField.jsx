import { useEffect, useState } from "react";
import { api } from "../api/client";

const LocationField = ({ label, value, onChangeText, onSelectSuggestion }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    if (!value || value.length < 3) {
      setSuggestions([]);
      return () => controller.abort();
    }

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const { data } = await api.get("/api/geo/search", {
          params: { q: value },
          signal: controller.signal,
        });
        setSuggestions(data.data || []);
      } catch (_error) {
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  return (
    <label className="location-field">
      {label}
      <input type="text" required value={value} onChange={(e) => onChangeText(e.target.value)} />
      {loading ? <p className="muted">Searching places...</p> : null}
      {suggestions.length > 0 ? (
        <div className="suggestion-list">
          {suggestions.map((item) => (
            <button
              className="suggestion-item"
              key={`${item.lat}-${item.lng}-${item.label}`}
              type="button"
              onClick={() => onSelectSuggestion(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </label>
  );
};

export default LocationField;
