import RealShelterMap from "../components/RealShelterMap";

/** The map: real shelters from MCF for the visible area and around the group's usual places. */
export default function MapPage() {
  return (
    <div className="absolute inset-0 flex flex-col">
      <RealShelterMap />
    </div>
  );
}
