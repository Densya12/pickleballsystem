
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "club_invites": {
                  Row: {
                    "club_id": string,"created_at": string,"created_by": string | null,"expires_at": string,"id": string,"revoked_at": string | null,"token": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "club_id": string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"revoked_at"?: string | null,"token"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "club_id"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"revoked_at"?: string | null,"token"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_invites_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"club_staff": {
                  Row: {
                    "club_id": string,"created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "club_id": string,"created_at"?: string,"role": string,"user_id": string
                  }
                  Update: {
                    "club_id"?: string,"created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "club_staff_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"clubs": {
                  Row: {
                    "cash_accepted": boolean,"city": string | null,"created_at": string,"created_by": string | null,"default_call_mode": string,"default_fee": number,"default_matchmaking": string,"default_points": number,"default_rotation": string,"entry_code": string,"gcash_name": string | null,"gcash_number": string | null,"id": string,"name": string,"payment_method": string,"payment_method_other": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cash_accepted"?: boolean,"city"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_call_mode"?: string,"default_fee"?: number,"default_matchmaking"?: string,"default_points"?: number,"default_rotation"?: string,"entry_code"?: string,"gcash_name"?: string | null,"gcash_number"?: string | null,"id"?: string,"name": string,"payment_method"?: string,"payment_method_other"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "cash_accepted"?: boolean,"city"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_call_mode"?: string,"default_fee"?: number,"default_matchmaking"?: string,"default_points"?: number,"default_rotation"?: string,"entry_code"?: string,"gcash_name"?: string | null,"gcash_number"?: string | null,"id"?: string,"name"?: string,"payment_method"?: string,"payment_method_other"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"courts": {
                  Row: {
                    "current_game_id": string | null,"format": string,"id": string,"label": string,"number": number,"session_id": string,"staying_ids": (string)[],"waiting_since": string | null,"winner_streak": number
                  }
                  ComputedFields: never
                  Insert: {
                    "current_game_id"?: string | null,"format"?: string,"id"?: string,"label": string,"number": number,"session_id": string,"staying_ids"?: (string)[],"waiting_since"?: string | null,"winner_streak"?: number
                  }
                  Update: {
                    "current_game_id"?: string | null,"format"?: string,"id"?: string,"label"?: string,"number"?: number,"session_id"?: string,"staying_ids"?: (string)[],"waiting_since"?: string | null,"winner_streak"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "courts_current_game_id_fkey"
      columns: ["current_game_id"]
isOneToOne: false
      referencedRelation: "games"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courts_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "actor": string | null,"created_at": string,"id": string,"payload": NonNullable<Json>,"session_id": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"session_id": string,"type": string
                  }
                  Update: {
                    "actor"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"session_id"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"games": {
                  Row: {
                    "call_note": Json | null,"court_id": string,"ended_at": string | null,"format": string,"id": string,"number": number,"player_ids": (string)[],"quiet_call": boolean,"session_id": string,"started_at": string,"stayed_ids": (string)[] | null,"voided_at": string | null,"winner_ids": (string)[] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "call_note"?: Json | null,"court_id": string,"ended_at"?: string | null,"format"?: string,"id"?: string,"number": number,"player_ids": (string)[],"quiet_call"?: boolean,"session_id": string,"started_at"?: string,"stayed_ids"?: (string)[] | null,"voided_at"?: string | null,"winner_ids"?: (string)[] | null
                  }
                  Update: {
                    "call_note"?: Json | null,"court_id"?: string,"ended_at"?: string | null,"format"?: string,"id"?: string,"number"?: number,"player_ids"?: (string)[],"quiet_call"?: boolean,"session_id"?: string,"started_at"?: string,"stayed_ids"?: (string)[] | null,"voided_at"?: string | null,"winner_ids"?: (string)[] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "games_court_id_fkey"
      columns: ["court_id"]
isOneToOne: false
      referencedRelation: "courts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "games_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "club_id": string,"created_at": string,"display_name": string,"dues_status": string,"id": string,"level": string,"notes": string | null,"skill": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "club_id": string,"created_at"?: string,"display_name": string,"dues_status"?: string,"id"?: string,"level"?: string,"notes"?: string | null,"skill"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "club_id"?: string,"created_at"?: string,"display_name"?: string,"dues_status"?: string,"id"?: string,"level"?: string,"notes"?: string | null,"skill"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"method": string | null,"reference_digits": string | null,"session_id": string,"session_player_id": string,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"method"?: string | null,"reference_digits"?: string | null,"session_id": string,"session_player_id": string,"status": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"method"?: string | null,"reference_digits"?: string | null,"session_id"?: string,"session_player_id"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_session_player_id_fkey"
      columns: ["session_player_id"]
isOneToOne: true
      referencedRelation: "session_players"
      referencedColumns: ["id"]
    }
                  ]
                },"session_players": {
                  Row: {
                    "client_id": string | null,"created_at": string,"device_id": string | null,"display_name": string,"games_played": number,"id": string,"is_walk_in": boolean,"level": string,"member_id": string | null,"missed_call": boolean,"not_ready_at": string | null,"payment_status": string,"queue_pos": number,"session_id": string,"skill": number | null,"skip_count": number,"status": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"device_id"?: string | null,"display_name": string,"games_played"?: number,"id"?: string,"is_walk_in"?: boolean,"level"?: string,"member_id"?: string | null,"missed_call"?: boolean,"not_ready_at"?: string | null,"payment_status"?: string,"queue_pos"?: number,"session_id": string,"skill"?: number | null,"skip_count"?: number,"status"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"device_id"?: string | null,"display_name"?: string,"games_played"?: number,"id"?: string,"is_walk_in"?: boolean,"level"?: string,"member_id"?: string | null,"missed_call"?: boolean,"not_ready_at"?: string | null,"payment_status"?: string,"queue_pos"?: number,"session_id"?: string,"skill"?: number | null,"skip_count"?: number,"status"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_players_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_players_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "archived_at": string | null,"archived_by": string | null,"call_mode": string,"cash_accepted": boolean,"club_id": string,"court_formats": (string)[],"courts_count": number,"created_at": string,"created_by": string | null,"display_token": string,"ended_at": string | null,"ends_at": string,"fee": number,"gcash_name": string | null,"gcash_number": string | null,"id": string,"join_code": string,"matchmaking": string,"name": string,"pay_first": boolean,"payment_method": string,"payment_method_other": string | null,"points_to": number,"rotation": string,"started_at": string | null,"starts_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"call_mode"?: string,"cash_accepted"?: boolean,"club_id": string,"court_formats": (string)[],"courts_count": number,"created_at"?: string,"created_by"?: string | null,"display_token"?: string,"ended_at"?: string | null,"ends_at": string,"fee": number,"gcash_name"?: string | null,"gcash_number"?: string | null,"id"?: string,"join_code"?: string,"matchmaking"?: string,"name": string,"pay_first"?: boolean,"payment_method"?: string,"payment_method_other"?: string | null,"points_to": number,"rotation": string,"started_at"?: string | null,"starts_at": string,"status"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"call_mode"?: string,"cash_accepted"?: boolean,"club_id"?: string,"court_formats"?: (string)[],"courts_count"?: number,"created_at"?: string,"created_by"?: string | null,"display_token"?: string,"ended_at"?: string | null,"ends_at"?: string,"fee"?: number,"gcash_name"?: string | null,"gcash_number"?: string | null,"id"?: string,"join_code"?: string,"matchmaking"?: string,"name"?: string,"pay_first"?: boolean,"payment_method"?: string,"payment_method_other"?: string | null,"points_to"?: number,"rotation"?: string,"started_at"?: string | null,"starts_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_club_id_fkey"
      columns: ["club_id"]
isOneToOne: false
      referencedRelation: "clubs"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_advancement_actions": {
                  Row: {
                    "actor": string | null,"after_value": NonNullable<Json>,"before_value": NonNullable<Json>,"created_at": string,"payload": NonNullable<Json>,"request_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"after_value": NonNullable<Json>,"before_value": NonNullable<Json>,"created_at"?: string,"payload": NonNullable<Json>,"request_id": string,"tournament_id": string
                  }
                  Update: {
                    "actor"?: string | null,"after_value"?: NonNullable<Json>,"before_value"?: NonNullable<Json>,"created_at"?: string,"payload"?: NonNullable<Json>,"request_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_advancement_actions_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_bracket_nodes": {
                  Row: {
                    "bye": boolean,"director_override": Json | null,"fixture_id": string | null,"id": string,"loser": string | null,"position": number,"round_number": number,"settled": boolean,"source_a": NonNullable<Json>,"source_b": NonNullable<Json>,"stage": string,"team_a": string | null,"team_b": string | null,"tournament_id": string,"winner": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bye"?: boolean,"director_override"?: Json | null,"fixture_id"?: string | null,"id"?: string,"loser"?: string | null,"position": number,"round_number": number,"settled"?: boolean,"source_a": NonNullable<Json>,"source_b": NonNullable<Json>,"stage": string,"team_a"?: string | null,"team_b"?: string | null,"tournament_id": string,"winner"?: string | null
                  }
                  Update: {
                    "bye"?: boolean,"director_override"?: Json | null,"fixture_id"?: string | null,"id"?: string,"loser"?: string | null,"position"?: number,"round_number"?: number,"settled"?: boolean,"source_a"?: NonNullable<Json>,"source_b"?: NonNullable<Json>,"stage"?: string,"team_a"?: string | null,"team_b"?: string | null,"tournament_id"?: string,"winner"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_bracket_nodes_fixture_id_fkey"
      columns: ["fixture_id"]
isOneToOne: true
      referencedRelation: "tournament_fixtures"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_bracket_nodes_loser_fkey"
      columns: ["loser"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_bracket_nodes_team_a_fkey"
      columns: ["team_a"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_bracket_nodes_team_b_fkey"
      columns: ["team_b"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_bracket_nodes_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_bracket_nodes_winner_fkey"
      columns: ["winner"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_director_orders": {
                  Row: {
                    "basis": string,"pool_number": number,"team_order": NonNullable<Json>,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basis": string,"pool_number": number,"team_order": NonNullable<Json>,"tournament_id": string
                  }
                  Update: {
                    "basis"?: string,"pool_number"?: number,"team_order"?: NonNullable<Json>,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_director_orders_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_exceptions": {
                  Row: {
                    "actor": string | null,"created_at": string,"fixture_id": string | null,"id": string,"kind": string,"reason": string,"stage": string,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"created_at"?: string,"fixture_id"?: string | null,"id"?: string,"kind": string,"reason": string,"stage"?: string,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "actor"?: string | null,"created_at"?: string,"fixture_id"?: string | null,"id"?: string,"kind"?: string,"reason"?: string,"stage"?: string,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_exceptions_fixture_id_fkey"
      columns: ["fixture_id"]
isOneToOne: false
      referencedRelation: "tournament_fixtures"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_exceptions_team_id_tournament_id_fkey"
      columns: ["team_id","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "tournament_exceptions_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_fixtures": {
                  Row: {
                    "administrative_kind": string | null,"administrative_scores": Json | null,"called_at": string | null,"court_number": number | null,"finished_at": string | null,"games": NonNullable<Json>,"id": string,"needs_review": boolean,"pool_id": string | null,"round_number": number,"score_revision": number,"scoring_rules": Json | null,"stage": string,"started_at": string | null,"status": string,"team_a": string,"team_b": string,"tournament_id": string,"winner": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "administrative_kind"?: string | null,"administrative_scores"?: Json | null,"called_at"?: string | null,"court_number"?: number | null,"finished_at"?: string | null,"games"?: NonNullable<Json>,"id"?: string,"needs_review"?: boolean,"pool_id"?: string | null,"round_number": number,"score_revision"?: number,"scoring_rules"?: Json | null,"stage"?: string,"started_at"?: string | null,"status"?: string,"team_a": string,"team_b": string,"tournament_id": string,"winner"?: string | null
                  }
                  Update: {
                    "administrative_kind"?: string | null,"administrative_scores"?: Json | null,"called_at"?: string | null,"court_number"?: number | null,"finished_at"?: string | null,"games"?: NonNullable<Json>,"id"?: string,"needs_review"?: boolean,"pool_id"?: string | null,"round_number"?: number,"score_revision"?: number,"scoring_rules"?: Json | null,"stage"?: string,"started_at"?: string | null,"status"?: string,"team_a"?: string,"team_b"?: string,"tournament_id"?: string,"winner"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_fixtures_pool_id_team_a_fkey"
      columns: ["pool_id","team_a"]
isOneToOne: false
      referencedRelation: "tournament_pool_teams"
      referencedColumns: ["pool_id","team_id"]
    },{
      foreignKeyName: "tournament_fixtures_pool_id_team_b_fkey"
      columns: ["pool_id","team_b"]
isOneToOne: false
      referencedRelation: "tournament_pool_teams"
      referencedColumns: ["pool_id","team_id"]
    },{
      foreignKeyName: "tournament_fixtures_pool_id_tournament_id_fkey"
      columns: ["pool_id","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_pools"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "tournament_fixtures_team_a_tournament_id_fkey"
      columns: ["team_a","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "tournament_fixtures_team_b_tournament_id_fkey"
      columns: ["team_b","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "tournament_fixtures_winner_fkey"
      columns: ["winner"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_lineup_actions": {
                  Row: {
                    "actor": string | null,"after_players": (string)[] | null,"auto": boolean,"before_players": (string)[] | null,"created_at": string,"game": number | null,"kind": string,"reason": string | null,"request_id": string,"team_id": string | null,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"after_players"?: (string)[] | null,"auto"?: boolean,"before_players"?: (string)[] | null,"created_at"?: string,"game"?: number | null,"kind": string,"reason"?: string | null,"request_id"?: string,"team_id"?: string | null,"tournament_id": string
                  }
                  Update: {
                    "actor"?: string | null,"after_players"?: (string)[] | null,"auto"?: boolean,"before_players"?: (string)[] | null,"created_at"?: string,"game"?: number | null,"kind"?: string,"reason"?: string | null,"request_id"?: string,"team_id"?: string | null,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_lineup_actions_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_lineup_actions_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_lineups": {
                  Row: {
                    "changed_after_lock": boolean,"game": number,"players": (number)[],"team_id": string,"tournament_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_after_lock"?: boolean,"game": number,"players": (number)[],"team_id": string,"tournament_id": string,"updated_at"?: string
                  }
                  Update: {
                    "changed_after_lock"?: boolean,"game"?: number,"players"?: (number)[],"team_id"?: string,"tournament_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_lineups_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_lineups_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_pool_teams": {
                  Row: {
                    "pool_id": string,"slot": number,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "pool_id": string,"slot": number,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "pool_id"?: string,"slot"?: number,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_pool_teams_pool_id_tournament_id_fkey"
      columns: ["pool_id","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_pools"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "tournament_pool_teams_team_id_tournament_id_fkey"
      columns: ["team_id","tournament_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["id","tournament_id"]
    }
                  ]
                },"tournament_pools": {
                  Row: {
                    "id": string,"pool_number": number,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"pool_number": number,"tournament_id": string
                  }
                  Update: {
                    "id"?: string,"pool_number"?: number,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_pools_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_publications": {
                  Row: {
                    "derived": Json | null,"derived_builds": number,"derived_dirty": boolean,"dirty": boolean,"display_locale": string,"display_theme": string,"enabled": boolean,"public_code": string,"settings_revision": number,"show_players": boolean,"snapshot": Json | null,"tournament_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "derived"?: Json | null,"derived_builds"?: number,"derived_dirty"?: boolean,"dirty"?: boolean,"display_locale"?: string,"display_theme"?: string,"enabled"?: boolean,"public_code"?: string,"settings_revision"?: number,"show_players"?: boolean,"snapshot"?: Json | null,"tournament_id": string,"version"?: number
                  }
                  Update: {
                    "derived"?: Json | null,"derived_builds"?: number,"derived_dirty"?: boolean,"dirty"?: boolean,"display_locale"?: string,"display_theme"?: string,"enabled"?: boolean,"public_code"?: string,"settings_revision"?: number,"show_players"?: boolean,"snapshot"?: Json | null,"tournament_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_publications_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: true
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_score_actions": {
                  Row: {
                    "actor": string | null,"after_value": NonNullable<Json>,"before_value": NonNullable<Json>,"created_at": string,"fixture_id": string,"payload": NonNullable<Json>,"request_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"after_value": NonNullable<Json>,"before_value": NonNullable<Json>,"created_at"?: string,"fixture_id": string,"payload": NonNullable<Json>,"request_id": string
                  }
                  Update: {
                    "actor"?: string | null,"after_value"?: NonNullable<Json>,"before_value"?: NonNullable<Json>,"created_at"?: string,"fixture_id"?: string,"payload"?: NonNullable<Json>,"request_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_score_actions_fixture_id_fkey"
      columns: ["fixture_id"]
isOneToOne: false
      referencedRelation: "tournament_fixtures"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_scorers": {
                  Row: {
                    "court_number": number,"tournament_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "court_number": number,"tournament_id": string,"user_id": string
                  }
                  Update: {
                    "court_number"?: number,"tournament_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_scorers_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_team_reservations": {
                  Row: {
                    "fixture_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fixture_id": string,"team_id": string
                  }
                  Update: {
                    "fixture_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_team_reservations_fixture_id_fkey"
      columns: ["fixture_id"]
isOneToOne: false
      referencedRelation: "tournament_fixtures"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_team_reservations_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
      referencedRelation: "tournament_teams"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_teams": {
                  Row: {
                    "arrived_at": string | null,"created_at": string,"id": string,"name": string,"player_categories": (string)[] | null,"players": (string)[],"present_players": (number)[] | null,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"created_at"?: string,"id"?: string,"name": string,"player_categories"?: (string)[] | null,"players": (string)[],"present_players"?: (number)[] | null,"tournament_id": string
                  }
                  Update: {
                    "arrived_at"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"player_categories"?: (string)[] | null,"players"?: (string)[],"present_players"?: (number)[] | null,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournaments": {
                  Row: {
                    "advancement_rules": Json | null,"archived_at": string | null,"archived_by": string | null,"bracket_qualifiers": Json | null,"bracket_slots": Json | null,"confirm_game_end": boolean,"court_count": number | null,"created_at": string,"created_by": string | null,"draw_payload": Json | null,"draw_request_id": string | null,"draw_source_revision": number | null,"event_date": string | null,"game_rules": NonNullable<Json>,"games_to_win": number | null,"id": string,"lineups_lock_auto": boolean,"lineups_locked_at": string | null,"minimum_rest_seconds": number,"name": string,"player_categories": NonNullable<Json>,"points_to_win": number | null,"pool_count": number | null,"qualification_overrides": NonNullable<Json>,"qualification_pending": boolean,"qualification_resolution": Json | null,"qualifiers_per_pool": number | null,"revision": number,"rules_confirmed": boolean,"scoring_format": string | null,"status": string,"team_composition": Json | null,"updated_at": string,"winning_margin": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "advancement_rules"?: Json | null,"archived_at"?: string | null,"archived_by"?: string | null,"bracket_qualifiers"?: Json | null,"bracket_slots"?: Json | null,"confirm_game_end"?: boolean,"court_count"?: number | null,"created_at"?: string,"created_by"?: string | null,"draw_payload"?: Json | null,"draw_request_id"?: string | null,"draw_source_revision"?: number | null,"event_date"?: string | null,"game_rules"?: NonNullable<Json>,"games_to_win"?: number | null,"id"?: string,"lineups_lock_auto"?: boolean,"lineups_locked_at"?: string | null,"minimum_rest_seconds"?: number,"name": string,"player_categories"?: NonNullable<Json>,"points_to_win"?: number | null,"pool_count"?: number | null,"qualification_overrides"?: NonNullable<Json>,"qualification_pending"?: boolean,"qualification_resolution"?: Json | null,"qualifiers_per_pool"?: number | null,"revision"?: number,"rules_confirmed"?: boolean,"scoring_format"?: string | null,"status"?: string,"team_composition"?: Json | null,"updated_at"?: string,"winning_margin"?: number | null
                  }
                  Update: {
                    "advancement_rules"?: Json | null,"archived_at"?: string | null,"archived_by"?: string | null,"bracket_qualifiers"?: Json | null,"bracket_slots"?: Json | null,"confirm_game_end"?: boolean,"court_count"?: number | null,"created_at"?: string,"created_by"?: string | null,"draw_payload"?: Json | null,"draw_request_id"?: string | null,"draw_source_revision"?: number | null,"event_date"?: string | null,"game_rules"?: NonNullable<Json>,"games_to_win"?: number | null,"id"?: string,"lineups_lock_auto"?: boolean,"lineups_locked_at"?: string | null,"minimum_rest_seconds"?: number,"name"?: string,"player_categories"?: NonNullable<Json>,"points_to_win"?: number | null,"pool_count"?: number | null,"qualification_overrides"?: NonNullable<Json>,"qualification_pending"?: boolean,"qualification_resolution"?: Json | null,"qualifiers_per_pool"?: number | null,"revision"?: number,"rules_confirmed"?: boolean,"scoring_format"?: string | null,"status"?: string,"team_composition"?: Json | null,"updated_at"?: string,"winning_margin"?: number | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invite":
{ Args: { "p_token": string }; Returns: string
                           },
"accept_organizer_invite":
{ Args: { "p_token": string }; Returns: string
                           },
"add_walk_in":
{ Args: { "p_client_id"?: string,"p_display_name": string,"p_level": string,"p_member_id"?: string,"p_payment"?: string,"p_reference"?: string,"p_session_id": string }; Returns: string
                           },
"admin_add_to_allowlist":
{ Args: { "p_email": string,"p_note"?: string }; Returns: boolean
                           },
"admin_archive_tournament":
{ Args: { "p_archive": boolean,"p_id": string,"p_revision": number }; Returns: undefined
                           },
"admin_confirm_tournament_advancement":
{ Args: { "p_args": Json,"p_confirm": boolean,"p_expected": string,"p_id": string,"p_kind": string,"p_request": string }; Returns: Json
                           },
"admin_confirm_tournament_draw":
{ Args: { "p_id": string,"p_pools": Json,"p_qualifiers": number,"p_request_id": string,"p_revision": number }; Returns: number
                           },
"admin_create_organizer_invite":
{ Args: { "p_note"?: string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"admin_create_tournament":
{ Args: { "p_court_count"?: number,"p_event_date"?: string,"p_name": string }; Returns: string
                           },
"admin_delete_tournament":
{ Args: { "p_id": string,"p_revision": number }; Returns: undefined
                           },
"admin_get_tournament":
{ Args: { "p_id": string }; Returns: {
              "court_count": number,"event_date": string,"id": string,"name": string,"revision": number,"teams": Json
            }[]
                           },
"admin_get_tournament_publication":
{ Args: { "p_id": string }; Returns: Json
                           },
"admin_get_tournament_state":
{ Args: { "p_id": string }; Returns: {
              "court_count": number,"draw": Json,"event_date": string,"id": string,"name": string,"revision": number,"status": string,"teams": Json
            }[]
                           },
"admin_import_tournament_teams":
{ Args: { "p_revision": number,"p_rows": Json,"p_tournament_id": string }; Returns: number
                           },
"admin_list_allowlist":
{ Args: Record<PropertyKey, never>; Returns: {
              "added_at": string,"email": string,"note": string
            }[]
                           },
"admin_list_organizer_invites":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"expires_at": string,"id": string,"note": string,"revoked_at": string,"status": string,"token": string,"used_at": string,"used_email": string
            }[]
                           },
"admin_list_tournaments":
{ Args: Record<PropertyKey, never>; Returns: {
              "advancement_rules": Json | null,
"archived_at": string | null,
"archived_by": string | null,
"bracket_qualifiers": Json | null,
"bracket_slots": Json | null,
"confirm_game_end": boolean,
"court_count": number | null,
"created_at": string,
"created_by": string | null,
"draw_payload": Json | null,
"draw_request_id": string | null,
"draw_source_revision": number | null,
"event_date": string | null,
"game_rules": NonNullable<Json>,
"games_to_win": number | null,
"id": string,
"lineups_lock_auto": boolean,
"lineups_locked_at": string | null,
"minimum_rest_seconds": number,
"name": string,
"player_categories": NonNullable<Json>,
"points_to_win": number | null,
"pool_count": number | null,
"qualification_overrides": NonNullable<Json>,
"qualification_pending": boolean,
"qualification_resolution": Json | null,
"qualifiers_per_pool": number | null,
"revision": number,
"rules_confirmed": boolean,
"scoring_format": string | null,
"status": string,
"team_composition": Json | null,
"updated_at": string,
"winning_margin": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "tournaments"
        isOneToOne: false
        isSetofReturn: true
      } },
"admin_preview_tournament_advancement":
{ Args: { "p_args": Json,"p_id": string,"p_kind": string }; Returns: Json
                           },
"admin_recent_tournament_scorers":
{ Args: { "p_search"?: string }; Returns: {
              "email": string,"name": string
            }[]
                           },
"admin_remove_from_allowlist":
{ Args: { "p_email": string }; Returns: boolean
                           },
"admin_remove_tournament_team":
{ Args: { "p_revision": number,"p_team_id": string,"p_tournament_id": string }; Returns: undefined
                           },
"admin_revoke_organizer_invite":
{ Args: { "p_id": string }; Returns: undefined
                           },
"admin_save_tournament_team":
{ Args: { "p_name": string,"p_player_categories"?: (string)[],"p_players": (string)[],"p_revision": number,"p_team_id"?: string,"p_tournament_id": string }; Returns: string
                           },
"admin_set_tournament_board_display":
{ Args: { "p_id": string,"p_locale": string,"p_revision": number,"p_theme": string }; Returns: Json
                           },
"admin_set_tournament_publication":
{ Args: { "p_confirm_names"?: boolean,"p_enabled": boolean,"p_id": string,"p_revision": number,"p_show_players": boolean }; Returns: Json
                           },
"admin_tournament_advancement":
{ Args: { "p_id": string }; Returns: Json
                           },
"admin_tournament_desk":
{ Args: { "p_args": Json,"p_id": string,"p_kind": string,"p_revision": number }; Returns: undefined
                           },
"admin_tournament_lineups":
{ Args: { "p_args": Json,"p_id": string,"p_kind": string,"p_revision": number }; Returns: Json
                           },
"admin_tournament_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"court_count": number,"event_date": string,"id": string,"matches_done": number,"matches_total": number,"name": string,"phase": string,"revision": number,"team_count": number,"updated_at": string
            }[]
                           },
"admin_update_tournament":
{ Args: { "p_category_renames"?: Json,"p_court_count"?: number,"p_event_date"?: string,"p_id": string,"p_name": string,"p_player_categories"?: Json,"p_revision": number,"p_team_composition"?: Json }; Returns: undefined
                           },
"archive_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"call_mixed":
{ Args: { "p_court_id": string }; Returns: string
                           },
"call_next":
{ Args: { "p_court_id": string }; Returns: string
                           },
"can_create_club":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"checkin_preview":
{ Args: { "p_join_code": string }; Returns: {
              "courts_count": number,"ends_at": string,"fee": number,"gcash_name": string,"gcash_number": string,"name": string,"pay_first": boolean,"starts_at": string,"status": string,"waiting": number
            }[]
                           },
"club_entry":
{ Args: { "p_code": string }; Returns: {
              "club_name": string,"join_code": string,"status": string
            }[]
                           },
"confirm_payment":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"correct_game":
{ Args: { "p_game_id": string,"p_player_ids": (string)[],"p_winner_ids"?: (string)[] }; Returns: undefined
                           },
"create_club":
{ Args: { "p_city"?: string,"p_name": string }; Returns: string
                           },
"create_session":
{ Args: { "p_club_id": string,"p_court_formats"?: (string)[],"p_courts_count": number,"p_ends_at": string,"p_fee"?: number,"p_name": string,"p_pay_first"?: boolean,"p_points_to"?: number,"p_rotation"?: string,"p_start"?: boolean,"p_starts_at": string }; Returns: string
                           },
"delete_draft_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"end_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"finish_game":
{ Args: { "p_court_id": string,"p_game_id": string,"p_winner_ids"?: (string)[] }; Returns: string
                           },
"finish_open_play_lineup":
{ Args: { "p_court_id": string,"p_game_id": string,"p_lineup": (string)[],"p_session_id": string,"p_winner_ids"?: (string)[] }; Returns: string
                           },
"get_tournament_public_board":
{ Args: { "p_code": string,"p_known_version"?: number }; Returns: Json
                           },
"invite_preview":
{ Args: { "p_token": string }; Returns: {
              "already_staff": boolean,"club_name": string,"status": string
            }[]
                           },
"is_checkin_open":
{ Args: { "p_join_code": string }; Returns: boolean
                           },
"is_club_owner":
{ Args: { "p_club_id": string }; Returns: boolean
                           },
"is_club_staff":
{ Args: { "p_club_id": string }; Returns: boolean
                           },
"is_own_player":
{ Args: { "p_session_player_id": string }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_session_player":
{ Args: { "p_session_id": string }; Returns: boolean
                           },
"is_session_staff":
{ Args: { "p_session_id": string }; Returns: boolean
                           },
"join_session":
{ Args: { "p_display_name": string,"p_join_code": string,"p_level"?: string,"p_method"?: string,"p_reference"?: string }; Returns: string
                           },
"list_club_staff":
{ Args: { "p_club_id": string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"role": string,"user_id": string
            }[]
                           },
"my_last_profile":
{ Args: { "p_join_code": string }; Returns: {
              "display_name": string,"level": string
            }[]
                           },
"my_last_profile_v2":
{ Args: { "p_join_code": string }; Returns: {
              "display_name": string,"level": string,"skill": number
            }[]
                           },
"my_player":
{ Args: { "p_session_id": string }; Returns: {
              "display_name": string,"games_played": number,"id": string,"level": string,"not_ready_at": string,"queue_pos": number,"status": string
            }[]
                           },
"open_play_control":
{ Args: { "p_confirmed"?: boolean,"p_court_id"?: string,"p_game_id"?: string,"p_kind": string,"p_lineup"?: (string)[],"p_operation_id": string,"p_player_id": string,"p_queue_pos"?: number,"p_replacement_id"?: string,"p_replacement_pos"?: number,"p_session_id": string }; Returns: Json
                           },
"open_play_missed_calls":
{ Args: { "p_session_id": string }; Returns: (string)[]
                           },
"organizer_invite_preview":
{ Args: { "p_token": string }; Returns: string
                           },
"pause_player":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"player_leave":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"player_not_ready":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"player_pause":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"player_resume":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"player_submit_reference":
{ Args: { "p_player_id": string,"p_reference": string }; Returns: undefined
                           },
"queue_preview":
{ Args: { "p_session_id": string }; Returns: Json
                           },
"regenerate_entry_code":
{ Args: { "p_club_id": string }; Returns: string
                           },
"remove_player":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"remove_staff":
{ Args: { "p_club_id": string,"p_user_id": string }; Returns: undefined
                           },
"resume_player":
{ Args: { "p_player_id": string }; Returns: undefined
                           },
"save_player_as_member":
{ Args: { "p_create_new"?: boolean,"p_member_id"?: string,"p_player_id": string }; Returns: string
                           },
"session_eligible_count":
{ Args: { "p_session_id": string }; Returns: number
                           },
"session_standings":
{ Args: { "p_session_id": string }; Returns: {
              "display_name": string,"games": number,"losses": number,"rank": number,"session_player_id": string,"wins": number
            }[]
                           },
"set_court_format":
{ Args: { "p_court_id": string,"p_format": string }; Returns: undefined
                           },
"set_player_level":
{ Args: { "p_player_id": string,"p_skill": number }; Returns: undefined
                           },
"set_session_call_mode":
{ Args: { "p_call_mode": string,"p_session_id": string }; Returns: undefined
                           },
"set_session_matchmaking":
{ Args: { "p_matchmaking": string,"p_session_id": string }; Returns: undefined
                           },
"set_session_rotation":
{ Args: { "p_rotation": string,"p_session_id": string }; Returns: undefined
                           },
"sit_out":
{ Args: { "p_player_id": string }; Returns: string
                           },
"start_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"suggest_open_play_replacement":
{ Args: { "p_court_id"?: string,"p_game_id"?: string,"p_player_id": string,"p_session_id": string }; Returns: string
                           },
"swap_not_ready":
{ Args: { "p_court_id": string,"p_player_id": string }; Returns: string
                           },
"swap_sides":
{ Args: { "p_court_id": string,"p_other_id": string,"p_player_id": string }; Returns: undefined
                           },
"tournament_desk_poll":
{ Args: { "p_audit"?: boolean,"p_id": string,"p_known"?: Json }; Returns: Json
                           },
"tournament_desk_state":
{ Args: { "p_id": string }; Returns: Json
                           },
"tournament_score":
{ Args: { "p_args": Json,"p_kind": string,"p_match": string,"p_request": string,"p_revision": number }; Returns: Json
                           },
"tournament_scorer_events":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"unarchive_session":
{ Args: { "p_session_id": string }; Returns: undefined
                           },
"undo_last":
{ Args: { "p_session_id": string }; Returns: string
                           },
"undo_open_play_control":
{ Args: { "p_operation_id": string,"p_session_id": string }; Returns: undefined
                           },
"undo_payment":
{ Args: { "p_player_id": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
