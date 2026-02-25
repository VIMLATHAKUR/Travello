import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const RecenterMap = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    if (center?.lat && center?.lng) {
      map.setView([center.lat, center.lng], 15);
    }
  }, [center, map]);
  return null;
};

const SelectOnClick = ({ onSelect }) => {
  useMapEvents({
    click(event) {
      onSelect({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
};

const LocationPickerMap = ({ selectedCoords, onSelect }) => {
  const center = selectedCoords || { lat: 28.6139, lng: 77.209 };

  return (
    <div className="map-wrap">
      <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: "260px", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <RecenterMap center={center} />
        <SelectOnClick onSelect={onSelect} />
        {selectedCoords?.lat && selectedCoords?.lng ? (
          <Marker position={[selectedCoords.lat, selectedCoords.lng]} />
        ) : null}
      </MapContainer>
      <p className="muted">Tip: click on map to select exact location.</p>
    </div>
  );
};

export default LocationPickerMap;
