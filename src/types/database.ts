export type WineType =
  | 'red'
  | 'white'
  | 'rose'
  | 'sparkling'
  | 'dessert'
  | 'fortified'
  | 'orange';

export type WineLogStatus = 'cellar' | 'tasted' | 'wishlist';

export interface Wine {
  id: number;
  producer: string;
  name: string;
  vintage: number | null;
  wine_type: WineType;
  region: string | null;
  sub_region: string | null;
  country: string | null;
  appellation: string | null;
  varietals: string[];
  abv: number | null;
  body: string | null;
  tannin: string | null;
  acidity: string | null;
  sweetness: string | null;
  tasting_notes: string[];
  summary: string | null;
  food_pairings: string[];
  serving_temp: string | null;
  decant_time: string | null;
  drinking_window: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface WineLog {
  id: number;
  user_id: string;
  wine_id: number;
  rating: number | null;
  tasting_notes: string | null;
  price_paid: number | null;
  currency: string;
  purchase_location: string | null;
  photo_url: string | null;
  bottles_on_hand: number;
  status: WineLogStatus;
  flavor_tags: string[];
  drank_at: string;
  created_at: string;
  updated_at: string;
  wines: Wine;
}

export type WineRow = {
  id: number;
  producer: string;
  name: string;
  vintage: number | null;
  wine_type: WineType;
  region: string | null;
  sub_region: string | null;
  country: string | null;
  appellation: string | null;
  varietals: string[];
  abv: number | null;
  body: string | null;
  tannin: string | null;
  acidity: string | null;
  sweetness: string | null;
  tasting_notes: string[];
  summary: string | null;
  food_pairings: string[];
  serving_temp: string | null;
  decant_time: string | null;
  drinking_window: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type WineInsert = {
  id?: never;
  producer: string;
  name: string;
  vintage?: number | null;
  wine_type?: WineType;
  region?: string | null;
  sub_region?: string | null;
  country?: string | null;
  appellation?: string | null;
  varietals?: string[];
  abv?: number | null;
  body?: string | null;
  tannin?: string | null;
  acidity?: string | null;
  sweetness?: string | null;
  tasting_notes?: string[];
  summary?: string | null;
  food_pairings?: string[];
  serving_temp?: string | null;
  decant_time?: string | null;
  drinking_window?: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WineUpdate = Partial<WineInsert>;

export type WineLogRow = {
  id: number;
  user_id: string;
  wine_id: number;
  rating: number | null;
  tasting_notes: string | null;
  price_paid: number | null;
  currency: string;
  purchase_location: string | null;
  photo_url: string | null;
  bottles_on_hand: number;
  status: WineLogStatus;
  flavor_tags: string[];
  drank_at: string;
  created_at: string;
  updated_at: string;
};

export type WineLogInsert = {
  id?: never;
  user_id?: string;
  wine_id: number;
  rating?: number | null;
  tasting_notes?: string | null;
  price_paid?: number | null;
  currency?: string;
  purchase_location?: string | null;
  photo_url?: string | null;
  bottles_on_hand?: number;
  status?: WineLogStatus;
  flavor_tags?: string[];
  drank_at?: string;
  created_at?: string;
  updated_at?: string;
};

export type WineLogUpdate = {
  rating?: number | null;
  tasting_notes?: string | null;
  price_paid?: number | null;
  currency?: string;
  purchase_location?: string | null;
  photo_url?: string | null;
  bottles_on_hand?: number;
  status?: WineLogStatus;
  flavor_tags?: string[];
  drank_at?: string;
  updated_at?: string;
};

export type CorkyMessageRow = {
  id: number;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: string[];
  created_at: string;
};

export type CorkyMessageInsert = {
  id?: never;
  user_id?: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used?: string[];
  created_at?: string;
};

export type CorkyMessageUpdate = {
  content?: string;
  tools_used?: string[];
};

export interface Database {
  public: {
    Tables: {
      wines: {
        Row: WineRow;
        Insert: WineInsert;
        Update: WineUpdate;
        Relationships: [];
      };
      wine_logs: {
        Row: WineLogRow;
        Insert: WineLogInsert;
        Update: WineLogUpdate;
        Relationships: [
          {
            foreignKeyName: 'wine_logs_wine_id_fkey';
            columns: ['wine_id'];
            isOneToOne: false;
            referencedRelation: 'wines';
            referencedColumns: ['id'];
          }
        ];
      };
      corky_messages: {
        Row: CorkyMessageRow;
        Insert: CorkyMessageInsert;
        Update: CorkyMessageUpdate;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      save_confirmed_wine_and_log: {
        Args: {
          p_wine_id?: number | null;
          p_producer?: string | null;
          p_name?: string | null;
          p_vintage?: number | null;
          p_wine_type?: string;
          p_region?: string | null;
          p_sub_region?: string | null;
          p_country?: string | null;
          p_appellation?: string | null;
          p_varietals?: string[];
          p_abv?: number | null;
          p_body?: string | null;
          p_tannin?: string | null;
          p_acidity?: string | null;
          p_sweetness?: string | null;
          p_tasting_notes?: string[];
          p_summary?: string | null;
          p_food_pairings?: string[];
          p_serving_temp?: string | null;
          p_decant_time?: string | null;
          p_drinking_window?: string | null;
          p_rating?: number | null;
          p_price_paid?: number | null;
          p_purchase_location?: string | null;
          p_bottles_on_hand?: number;
          p_personal_notes?: string | null;
          p_photo_url?: string | null;
          p_status?: WineLogStatus;
          p_flavor_tags?: string[];
        };
        Returns: number;
      };
      uncork_bottle: {
        Args: {
          p_log_id: number;
          p_rating?: number | null;
          p_flavor_tags?: string[] | null;
          p_tasting_notes?: string | null;
        };
        Returns: WineLogRow;
      };
      search_wine_catalog: {
        Args: {
          p_query?: string | null;
          p_wine_type?: string | null;
          p_limit?: number;
        };
        Returns: WineRow[];
      };
    };
  };
}

export interface ExtractedWineProfile {
  id?: number;
  producer: string;
  name: string;
  vintage: number | null;
  wine_type: WineType;
  region: string | null;
  sub_region: string | null;
  country: string | null;
  appellation: string | null;
  varietals: string[];
  abv: number | null;
  body: string | null;
  tannin: string | null;
  acidity: string | null;
  sweetness: string | null;
  tasting_notes: string[];
  summary: string | null;
  food_pairings: string[];
  serving_temp: string | null;
  decant_time: string | null;
  drinking_window: string | null;
}

export type CorkyActionStatus = 'pending' | 'confirmed' | 'cancelled';

export interface ProposedUncorkAction {
  id: string;
  type: 'uncork_bottle';
  logId: number;
  wineId: number;
  producer: string;
  name: string;
  vintage: number | null;
  wineType: WineType;
  region: string | null;
  currentBottlesOnHand: number;
  nextBottlesOnHand: number;
  nextStatus: WineLogStatus;
  rating: number | null;
  flavorTags: string[];
  tastingNotes: string | null;
}

export interface ProposedWishlistAction {
  id: string;
  type: 'add_to_wishlist';
  wineId: number | null;
  producer: string;
  name: string;
  vintage: number | null;
  wineType: WineType;
  region: string | null;
  country: string | null;
  varietals: string[];
  pricePaid: number | null;
  purchaseLocation: string | null;
  notes: string | null;
}

export interface ProposedStockChangeAction {
  id: string;
  type: 'update_stock';
  logId: number;
  wineId: number;
  producer: string;
  name: string;
  vintage: number | null;
  wineType: WineType;
  region: string | null;
  currentBottlesOnHand: number;
  nextBottlesOnHand: number;
  currentStatus: WineLogStatus;
  nextStatus: WineLogStatus;
  delta: number;
  reason: string | null;
}

export type CorkyProposedAction =
  | ProposedUncorkAction
  | ProposedWishlistAction
  | ProposedStockChangeAction;

export interface CorkyMessage {
  id: number | string;
  user_id?: string;
  role: 'user' | 'assistant';
  content: string;
  tools_used: string[];
  created_at: string;
  proposed_actions?: CorkyProposedAction[];
}
