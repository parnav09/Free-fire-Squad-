export type StratMeetMap = {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  format: "JPEG" | "PNG";
  bytes: number;
  sha256: string;
  assetType: "original";
};

export const STRAT_MEET_MAPS: StratMeetMap[] = [
  {
    id: "alpine",
    name: "Alpine",
    src: "/maps/full-map/alpine.jpg",
    width: 1024,
    height: 1024,
    format: "JPEG",
    bytes: 398831,
    sha256: "f78d73e56d62094ad4375c44d1320e3cdc5189a691aefb1e64a480c609506f5b",
    assetType: "original",
  },
  {
    id: "bermuda-remastered",
    name: "Bermuda Remastered",
    src: "/maps/full-map/bermuda-remastered.jpg",
    width: 1024,
    height: 1024,
    format: "JPEG",
    bytes: 444241,
    sha256: "6a5044d484ea362809dad48389f8b65a9bcb29cd63e6dedf7c8785a638336950",
    assetType: "original",
  },
  {
    id: "bermuda",
    name: "Bermuda",
    src: "/maps/full-map/bermuda.png",
    width: 938,
    height: 938,
    format: "PNG",
    bytes: 494763,
    sha256: "f91b33cf79d1bb8faad148bb9febc8c254893ea95e6c4b569d655345e51934fc",
    assetType: "original",
  },
  {
    id: "kalahari",
    name: "Kalahari",
    src: "/maps/full-map/kalahari.jpg",
    width: 1024,
    height: 1024,
    format: "JPEG",
    bytes: 408650,
    sha256: "39a5e425841a473a020c9ca62414c063cf99b27d8bd6ea47ee14c9c04239cd29",
    assetType: "original",
  },
  {
    id: "nexterra",
    name: "Nexterra",
    src: "/maps/full-map/nexterra.jpg",
    width: 1024,
    height: 1024,
    format: "JPEG",
    bytes: 539346,
    sha256: "992eec1a3d8cf62de22da3a316a884b8daa16cea3a7dc6af546411200a7bed57",
    assetType: "original",
  },
  {
    id: "purgatory",
    name: "Purgatory",
    src: "/maps/full-map/purgatory.jpg",
    width: 1000,
    height: 1000,
    format: "JPEG",
    bytes: 515843,
    sha256: "3bc257014b35937736d9b03285cd82b3f371d3762de30dfa97aff1d627f0e187",
    assetType: "original",
  },
  {
    id: "solara",
    name: "Solara",
    src: "/maps/full-map/solara.jpg",
    width: 4096,
    height: 4096,
    format: "JPEG",
    bytes: 1396102,
    sha256: "423e21622848c9191262d81d727ff277db21e9de28bcd1887cdf99af823390c9",
    assetType: "original",
  },
];
