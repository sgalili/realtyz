export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_deletion_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_lead_limits: {
        Row: {
          daily_count: number | null
          daily_spend_ils: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          daily_count?: number | null
          daily_spend_ils?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          daily_count?: number | null
          daily_spend_ils?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_lead_limits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      action_pricing: {
        Row: {
          action_key: string
          label_he: string
          price_agorot: number
          sort_order: number
          unit_he: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          action_key: string
          label_he: string
          price_agorot?: number
          sort_order?: number
          unit_he?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action_key?: string
          label_he?: string
          price_agorot?: number
          sort_order?: number
          unit_he?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      admin_account_notes: {
        Row: {
          completed: boolean
          note: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          note?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          completed?: boolean
          note?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_approved_broker_licenses: {
        Row: {
          approved_at: string
          approved_by: string
          license_number: string
          request_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_by: string
          license_number: string
          request_id?: string | null
          user_id: string
        }
        Update: {
          approved_at?: string
          approved_by?: string
          license_number?: string
          request_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_broker_onboarding: {
        Row: {
          contact_completed_at: string | null
          contact_completed_by: string | null
          contact_status: string
          created_at: string
          created_by: string
          email_consent_at: string | null
          email_consent_by: string | null
          email_consent_note: string | null
          email_invited_at: string | null
          email_message_id: string | null
          email_unsubscribe_token: string
          email_unsubscribed_at: string | null
          first_invitation_at: string | null
          first_invitation_channel: string | null
          first_login_at: string | null
          import_source: string | null
          imported_license_number: string | null
          invitation_clicked_at: string | null
          invitation_link_token: string
          invitation_message_id: string | null
          invitation_restart_at: string | null
          invited_at: string | null
          license_blocked_at: string | null
          license_grace_ends_at: string | null
          license_grace_started_at: string | null
          license_verified_at: string | null
          manual_request_id: string | null
          user_id: string
          yad2_total_listings: number | null
        }
        ComputedFields: never
        Insert: {
          contact_completed_at?: string | null
          contact_completed_by?: string | null
          contact_status?: string
          created_at?: string
          created_by: string
          email_consent_at?: string | null
          email_consent_by?: string | null
          email_consent_note?: string | null
          email_invited_at?: string | null
          email_message_id?: string | null
          email_unsubscribe_token?: string
          email_unsubscribed_at?: string | null
          first_invitation_at?: string | null
          first_invitation_channel?: string | null
          first_login_at?: string | null
          import_source?: string | null
          imported_license_number?: string | null
          invitation_clicked_at?: string | null
          invitation_link_token?: string
          invitation_message_id?: string | null
          invitation_restart_at?: string | null
          invited_at?: string | null
          license_blocked_at?: string | null
          license_grace_ends_at?: string | null
          license_grace_started_at?: string | null
          license_verified_at?: string | null
          manual_request_id?: string | null
          user_id: string
          yad2_total_listings?: number | null
        }
        Update: {
          contact_completed_at?: string | null
          contact_completed_by?: string | null
          contact_status?: string
          created_at?: string
          created_by?: string
          email_consent_at?: string | null
          email_consent_by?: string | null
          email_consent_note?: string | null
          email_invited_at?: string | null
          email_message_id?: string | null
          email_unsubscribe_token?: string
          email_unsubscribed_at?: string | null
          first_invitation_at?: string | null
          first_invitation_channel?: string | null
          first_login_at?: string | null
          import_source?: string | null
          imported_license_number?: string | null
          invitation_clicked_at?: string | null
          invitation_link_token?: string
          invitation_message_id?: string | null
          invitation_restart_at?: string | null
          invited_at?: string | null
          license_blocked_at?: string | null
          license_grace_ends_at?: string | null
          license_grace_started_at?: string | null
          license_verified_at?: string | null
          manual_request_id?: string | null
          user_id?: string
          yad2_total_listings?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_broker_onboarding_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_email_reinvitation_sends: {
        Row: {
          broker_id: string
          created_at: string
          created_by: string
          message_id: string | null
          request_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          created_at?: string
          created_by: string
          message_id?: string | null
          request_id: string
          status: string
        }
        Update: {
          broker_id?: string
          created_at?: string
          created_by?: string
          message_id?: string | null
          request_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_email_reinvitation_sends_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_leads: {
        Row: {
          attempted_target: number | null
          created_at: string
          current_target: number | null
          id: string
          lead_type: string
          metadata: NonNullable<Json>
          status: string
          updated_at: string
          user_email: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_target?: number | null
          created_at?: string
          current_target?: number | null
          id?: string
          lead_type?: string
          metadata?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_email?: string | null
          user_id: string
        }
        Update: {
          attempted_target?: number | null
          created_at?: string
          current_target?: number | null
          id?: string
          lead_type?: string
          metadata?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      affiliate_conversation_access: {
        Row: {
          access_reason: string
          affiliate_user_id: string
          created_at: string
          id: string
          lead_id: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          access_reason: string
          affiliate_user_id: string
          created_at?: string
          id?: string
          lead_id: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          access_reason?: string
          affiliate_user_id?: string
          created_at?: string
          id?: string
          lead_id?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_conversation_access_affiliate_user_id_fkey"
            columns: ["affiliate_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_conversation_access_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_conversation_access_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_lead_submissions: {
        Row: {
          affiliate_id: string
          broker_id: string
          closed_at: string | null
          created_at: string
          earned_amount: number
          id: string
          lead_email: string | null
          lead_id: string | null
          lead_name: string
          lead_phone: string | null
          listing_id: string | null
          notes: string | null
          partner_net_amount: number
          realtyz_commission_amount: number
          realtyz_commission_rate: number
          referral_id: string | null
          settlement_status: string
          status: string
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
          tier4_amount: number
          tier4_type: string
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          broker_id: string
          closed_at?: string | null
          created_at?: string
          earned_amount?: number
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name: string
          lead_phone?: string | null
          listing_id?: string | null
          notes?: string | null
          partner_net_amount?: number
          realtyz_commission_amount?: number
          realtyz_commission_rate?: number
          referral_id?: string | null
          settlement_status?: string
          status?: string
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier3_type?: string
          tier4_amount?: number
          tier4_type?: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          affiliate_id?: string
          broker_id?: string
          closed_at?: string | null
          created_at?: string
          earned_amount?: number
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name?: string
          lead_phone?: string | null
          listing_id?: string | null
          notes?: string | null
          partner_net_amount?: number
          realtyz_commission_amount?: number
          realtyz_commission_rate?: number
          referral_id?: string | null
          settlement_status?: string
          status?: string
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier3_type?: string
          tier4_amount?: number
          tier4_type?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_lead_submissions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_lead_submissions_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_lead_submissions_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "affiliate_referrals"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_plans: {
        Row: {
          annual_paid_months: number
          contact_limit: number
          created_at: string
          id: string
          is_active: boolean
          monthly_price_ils: number
          name_he: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          annual_paid_months?: number
          contact_limit: number
          created_at?: string
          id?: string
          is_active?: boolean
          monthly_price_ils: number
          name_he: string
          slug: string
          sort_order?: number
        }
        Update: {
          annual_paid_months?: number
          contact_limit?: number
          created_at?: string
          id?: string
          is_active?: boolean
          monthly_price_ils?: number
          name_he?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      affiliate_profiles: {
        Row: {
          auto_funnel_enabled: boolean
          billing_period: string
          created_at: string
          display_name: string | null
          license_holder_name: string | null
          license_number: string | null
          license_rejection_reason: string | null
          license_status: string
          license_submitted_at: string | null
          license_verified_at: string | null
          license_verified_by: string | null
          payout_details: string | null
          phone: string | null
          plan_slug: string
          rita_auto_mode: boolean
          terms_accepted_at: string | null
          terms_version: string | null
          trust_score: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_funnel_enabled?: boolean
          billing_period?: string
          created_at?: string
          display_name?: string | null
          license_holder_name?: string | null
          license_number?: string | null
          license_rejection_reason?: string | null
          license_status?: string
          license_submitted_at?: string | null
          license_verified_at?: string | null
          license_verified_by?: string | null
          payout_details?: string | null
          phone?: string | null
          plan_slug?: string
          rita_auto_mode?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
          trust_score?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_funnel_enabled?: boolean
          billing_period?: string
          created_at?: string
          display_name?: string | null
          license_holder_name?: string | null
          license_number?: string | null
          license_rejection_reason?: string | null
          license_status?: string
          license_submitted_at?: string | null
          license_verified_at?: string | null
          license_verified_by?: string | null
          payout_details?: string | null
          phone?: string | null
          plan_slug?: string
          rita_auto_mode?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
          trust_score?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_profiles_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_referrals: {
        Row: {
          affiliate_id: string
          broker_id: string
          channel: string | null
          clicks: number
          created_at: string
          id: string
          lead_id: string | null
          leftover_discount_type: string
          leftover_discount_value: number
          listing_id: string | null
          notes: string | null
          reward_amount: number
          reward_type: string
          settled_at: string | null
          settlement_status: string
          status: string
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
          tracking_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          broker_id: string
          channel?: string | null
          clicks?: number
          created_at?: string
          id?: string
          lead_id?: string | null
          leftover_discount_type?: string
          leftover_discount_value?: number
          listing_id?: string | null
          notes?: string | null
          reward_amount?: number
          reward_type?: string
          settled_at?: string | null
          settlement_status?: string
          status?: string
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier3_type?: string
          tracking_code: string
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          broker_id?: string
          channel?: string | null
          clicks?: number
          created_at?: string
          id?: string
          lead_id?: string | null
          leftover_discount_type?: string
          leftover_discount_value?: number
          listing_id?: string | null
          notes?: string | null
          reward_amount?: number
          reward_type?: string
          settled_at?: string | null
          settlement_status?: string
          status?: string
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier3_type?: string
          tracking_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_referrals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_referrals_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_share_deliveries: {
        Row: {
          affiliate_id: string
          broker_id: string
          channel: string
          created_at: string
          delivery_result: NonNullable<Json>
          delivery_status: string
          id: string
          lead_id: string | null
          listing_id: string
          message: string
          recipient_email: string | null
          recipient_name: string | null
          recipient_phone: string | null
          referral_id: string
          short_url: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          broker_id: string
          channel: string
          created_at?: string
          delivery_result?: NonNullable<Json>
          delivery_status?: string
          id?: string
          lead_id?: string | null
          listing_id: string
          message: string
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          referral_id: string
          short_url: string
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          broker_id?: string
          channel?: string
          created_at?: string
          delivery_result?: NonNullable<Json>
          delivery_status?: string
          id?: string
          lead_id?: string | null
          listing_id?: string
          message?: string
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          referral_id?: string
          short_url?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_share_deliveries_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_share_deliveries_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_share_deliveries_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "affiliate_referrals"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_learning_lexicon: {
        Row: {
          context: string | null
          created_at: string
          extracted_rule_insight: string | null
          id: string
          listing_id: string | null
          original_ai_text: string
          user_edited_text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          context?: string | null
          created_at?: string
          extracted_rule_insight?: string | null
          id?: string
          listing_id?: string | null
          original_ai_text: string
          user_edited_text: string
          user_id: string
        }
        Update: {
          context?: string | null
          created_at?: string
          extracted_rule_insight?: string | null
          id?: string
          listing_id?: string | null
          original_ai_text?: string
          user_edited_text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_learning_lexicon_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_personas: {
        Row: {
          created_at: string
          id: string
          language: string
          professional_bio: string | null
          selling_philosophy: string | null
          signature: string | null
          style_calibration: Json | null
          style_calibration_updated_at: string | null
          tone: string
          tone_custom: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language?: string
          professional_bio?: string | null
          selling_philosophy?: string | null
          signature?: string | null
          style_calibration?: Json | null
          style_calibration_updated_at?: string | null
          tone?: string
          tone_custom?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          language?: string
          professional_bio?: string | null
          selling_philosophy?: string | null
          signature?: string | null
          style_calibration?: Json | null
          style_calibration_updated_at?: string | null
          tone?: string
          tone_custom?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_chat_threads: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          title: string | null
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          title?: string | null
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          title?: string | null
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      ai_content_logs: {
        Row: {
          created_at: string | null
          created_by: string | null
          generated_text: string | null
          id: string
          listing_id: string | null
          media_urls: NonNullable<Json>
          platform: string | null
          topic: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          generated_text?: string | null
          id?: string
          listing_id?: string | null
          media_urls?: NonNullable<Json>
          platform?: string | null
          topic?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          generated_text?: string | null
          id?: string
          listing_id?: string | null
          media_urls?: NonNullable<Json>
          platform?: string | null
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_content_logs_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_drawer_history: {
        Row: {
          content: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          role: string
          thread_id: string | null
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          role: string
          thread_id?: string | null
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          role?: string
          thread_id?: string | null
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_drawer_history_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      api_configs: {
        Row: {
          api_key: string
          id: string
          is_active: boolean | null
          service_name: string
          updated_at: string | null
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          api_key: string
          id?: string
          is_active?: boolean | null
          service_name: string
          updated_at?: string | null
          webhook_url?: string | null
        }
        Update: {
          api_key?: string
          id?: string
          is_active?: boolean | null
          service_name?: string
          updated_at?: string | null
          webhook_url?: string | null
        }
        Relationships: []
      }
      app_feedback: {
        Row: {
          attachments: NonNullable<Json>
          content: string
          created_at: string
          id: string
          rendered_body: string
          sender_name: string
          topic: string
          user_id: string
          whatsapp_result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          content: string
          created_at?: string
          id: string
          rendered_body: string
          sender_name: string
          topic: string
          user_id: string
          whatsapp_result?: NonNullable<Json>
        }
        Update: {
          attachments?: NonNullable<Json>
          content?: string
          created_at?: string
          id?: string
          rendered_body?: string
          sender_name?: string
          topic?: string
          user_id?: string
          whatsapp_result?: NonNullable<Json>
        }
        Relationships: []
      }
      app_source_reports: {
        Row: {
          host: string
          reported_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          host: string
          reported_at?: string
          source: string
        }
        Update: {
          host?: string
          reported_at?: string
          source?: string
        }
        Relationships: []
      }
      approval_queue: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          confidence_score: number
          content_type: string
          created_at: string
          created_by_ai: boolean
          edited_content: string | null
          id: string
          live_post_url: string | null
          low_confidence_reason: string | null
          metadata: NonNullable<Json>
          platform: string
          posted_at: string | null
          posted_by: string | null
          proposed_content: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          requires_human_review: boolean
          source_citations: NonNullable<Json>
          status: string
          target_label: string | null
          target_lead_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          confidence_score?: number
          content_type?: string
          created_at?: string
          created_by_ai?: boolean
          edited_content?: string | null
          id?: string
          live_post_url?: string | null
          low_confidence_reason?: string | null
          metadata?: NonNullable<Json>
          platform?: string
          posted_at?: string | null
          posted_by?: string | null
          proposed_content: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          requires_human_review?: boolean
          source_citations?: NonNullable<Json>
          status?: string
          target_label?: string | null
          target_lead_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          confidence_score?: number
          content_type?: string
          created_at?: string
          created_by_ai?: boolean
          edited_content?: string | null
          id?: string
          live_post_url?: string | null
          low_confidence_reason?: string | null
          metadata?: NonNullable<Json>
          platform?: string
          posted_at?: string | null
          posted_by?: string | null
          proposed_content?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          requires_human_review?: boolean
          source_citations?: NonNullable<Json>
          status?: string
          target_label?: string | null
          target_lead_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string
          created_at: string
          details: Json | null
          id: string
          ip_address: string | null
          target_id: string | null
          target_table: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_id: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: []
      }
      automation_runs: {
        Row: {
          action_type: string
          automation_id: string | null
          created_at: string
          error: string | null
          executed_at: string | null
          id: string
          lead_id: string | null
          payload: NonNullable<Json>
          scheduled_for: string
          status: string
          summary: string | null
          trigger_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          automation_id?: string | null
          created_at?: string
          error?: string | null
          executed_at?: string | null
          id?: string
          lead_id?: string | null
          payload?: NonNullable<Json>
          scheduled_for?: string
          status?: string
          summary?: string | null
          trigger_type: string
          user_id: string
        }
        Update: {
          action_type?: string
          automation_id?: string | null
          created_at?: string
          error?: string | null
          executed_at?: string | null
          id?: string
          lead_id?: string | null
          payload?: NonNullable<Json>
          scheduled_for?: string
          status?: string
          summary?: string | null
          trigger_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_runs_automation_id_fkey"
            columns: ["automation_id"]
            isOneToOne: false
            referencedRelation: "automations"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          action_config: NonNullable<Json>
          action_type: string
          created_at: string
          description: string | null
          id: string
          is_enabled: boolean
          last_run_at: string | null
          name: string
          run_count: number
          template_key: string | null
          trigger_config: NonNullable<Json>
          trigger_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_config?: NonNullable<Json>
          action_type: string
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          last_run_at?: string | null
          name: string
          run_count?: number
          template_key?: string | null
          trigger_config?: NonNullable<Json>
          trigger_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action_config?: NonNullable<Json>
          action_type?: string
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          last_run_at?: string | null
          name?: string
          run_count?: number
          template_key?: string | null
          trigger_config?: NonNullable<Json>
          trigger_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      autopilot_queue: {
        Row: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          last_error: string | null
          lead_id: string
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          message_content: string
          message_id: string | null
          scheduled_at: string
          sent_at: string | null
          status: string
          template_id: string | null
          template_language: string | null
          template_variables: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          campaign_id?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          lead_id: string
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          message_content: string
          message_id?: string | null
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          template_id?: string | null
          template_language?: string | null
          template_variables?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          campaign_id?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          lead_id?: string
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          message_content?: string
          message_id?: string | null
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          template_id?: string | null
          template_language?: string | null
          template_variables?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "autopilot_queue_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autopilot_queue_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      balance_adjustments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: []
      }
      booking_tokens: {
        Row: {
          created_at: string
          duration_minutes: number
          expires_at: string
          id: string
          lead_email: string | null
          lead_id: string | null
          lead_name: string | null
          lead_phone: string | null
          meeting_id: string | null
          proposed_slots: NonNullable<Json>
          selected_slot: string | null
          status: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: number
          expires_at?: string
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name?: string | null
          lead_phone?: string | null
          meeting_id?: string | null
          proposed_slots?: NonNullable<Json>
          selected_slot?: string | null
          status?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number
          expires_at?: string
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name?: string | null
          lead_phone?: string | null
          meeting_id?: string | null
          proposed_slots?: NonNullable<Json>
          selected_slot?: string | null
          status?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_tokens_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_certificate_checks: {
        Row: {
          certificate_name: string | null
          created_at: string
          id: string
          license_number: string | null
          registry_name: string | null
          safe_message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          certificate_name?: string | null
          created_at?: string
          id?: string
          license_number?: string | null
          registry_name?: string | null
          safe_message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          certificate_name?: string | null
          created_at?: string
          id?: string
          license_number?: string | null
          registry_name?: string | null
          safe_message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_certificate_checks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_gender_classifications: {
        Row: {
          checked_at: string
          classified_name: string
          result: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          classified_name: string
          result: string
          user_id: string
        }
        Update: {
          checked_at?: string
          classified_name?: string
          result?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_gender_classifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_import_agency_registry: {
        Row: {
          agency_key: string
          checked_at: string
          criteria_key: string
          listing_count: number | null
          outcome: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          agency_key: string
          checked_at?: string
          criteria_key: string
          listing_count?: number | null
          outcome: string
          reason: string
        }
        Update: {
          agency_key?: string
          checked_at?: string
          criteria_key?: string
          listing_count?: number | null
          outcome?: string
          reason?: string
        }
        Relationships: []
      }
      broker_import_jobs: {
        Row: {
          brokers_done: number
          checkpoint: NonNullable<Json>
          created_at: string
          created_by: string
          developers_done: number
          error: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          listings_done: number
          max_listings: number
          min_listings: number
          projects_done: number
          repeat_enabled: boolean
          repeat_parent_id: string | null
          repeat_seed: Json | null
          skipped: number
          stage: string
          status: string
          step_average_ms: number | null
          step_started_at: string
          target_brokers: number
          units_done: number
          updated_at: string
          workspace_owner_id: string
          spawn_repeated_import: string | null
        }
        ComputedFields: "spawn_repeated_import"
        Insert: {
          brokers_done?: number
          checkpoint?: NonNullable<Json>
          created_at?: string
          created_by: string
          developers_done?: number
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          listings_done?: number
          max_listings: number
          min_listings: number
          projects_done?: number
          repeat_enabled?: boolean
          repeat_parent_id?: string | null
          repeat_seed?: Json | null
          skipped?: number
          stage?: string
          status?: string
          step_average_ms?: number | null
          step_started_at?: string
          target_brokers: number
          units_done?: number
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          brokers_done?: number
          checkpoint?: NonNullable<Json>
          created_at?: string
          created_by?: string
          developers_done?: number
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          listings_done?: number
          max_listings?: number
          min_listings?: number
          projects_done?: number
          repeat_enabled?: boolean
          repeat_parent_id?: string | null
          repeat_seed?: Json | null
          skipped?: number
          stage?: string
          status?: string
          step_average_ms?: number | null
          step_started_at?: string
          target_brokers?: number
          units_done?: number
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_import_jobs_repeat_parent_id_fkey"
            columns: ["repeat_parent_id"]
            isOneToOne: false
            referencedRelation: "broker_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_import_scrape_cache: {
        Row: {
          cache_key: string
          fetched_at: string
          hits: number
          kind: string
          results: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          fetched_at?: string
          hits?: number
          kind: string
          results?: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          fetched_at?: string
          hits?: number
          kind?: string
          results?: NonNullable<Json>
        }
        Relationships: []
      }
      broker_invitation_emails: {
        Row: {
          body_text: string
          broker_id: string
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          is_demo: boolean
          links: NonNullable<Json>
          message_id: string | null
          status: string
          subject: string
          to_email: string
        }
        ComputedFields: never
        Insert: {
          body_text: string
          broker_id: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          is_demo?: boolean
          links?: NonNullable<Json>
          message_id?: string | null
          status?: string
          subject: string
          to_email: string
        }
        Update: {
          body_text?: string
          broker_id?: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          is_demo?: boolean
          links?: NonNullable<Json>
          message_id?: string | null
          status?: string
          subject?: string
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_invitation_emails_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_invitation_sends: {
        Row: {
          broker_id: string
          created_at: string
          created_by: string
          delivery_error: Json | null
          delivery_status: string | null
          delivery_status_at: string | null
          message_id: string | null
          request_id: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          created_at?: string
          created_by: string
          delivery_error?: Json | null
          delivery_status?: string | null
          delivery_status_at?: string | null
          message_id?: string | null
          request_id: string
          status?: string
          template_name: string
        }
        Update: {
          broker_id?: string
          created_at?: string
          created_by?: string
          delivery_error?: Json | null
          delivery_status?: string | null
          delivery_status_at?: string | null
          message_id?: string | null
          request_id?: string
          status?: string
          template_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_invitation_sends_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_invitation_template_texts: {
        Row: {
          body: string
          gender: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          gender: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          gender?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      broker_invite_queue: {
        Row: {
          batch_id: string
          broker_id: string
          channel: string
          created_at: string
          created_by: string
          error: string | null
          id: string
          send_after: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          broker_id: string
          channel: string
          created_at?: string
          created_by: string
          error?: string | null
          id?: string
          send_after?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          broker_id?: string
          channel?: string
          created_at?: string
          created_by?: string
          error?: string | null
          id?: string
          send_after?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      broker_invite_schedules: {
        Row: {
          active: boolean
          channel: string
          created_at: string
          created_by: string
          daily_count: number
          end_minute: number
          id: string
          last_run_on: string | null
          start_minute: number
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          channel?: string
          created_at?: string
          created_by: string
          daily_count: number
          end_minute: number
          id?: string
          last_run_on?: string | null
          start_minute: number
          weekdays?: number[]
        }
        Update: {
          active?: boolean
          channel?: string
          created_at?: string
          created_by?: string
          daily_count?: number
          end_minute?: number
          id?: string
          last_run_on?: string | null
          start_minute?: number
          weekdays?: number[]
        }
        Relationships: []
      }
      broker_license_grace: {
        Row: {
          expired_at: string | null
          expires_at: string
          license_number: string
          resolved_at: string | null
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expired_at?: string | null
          expires_at: string
          license_number: string
          resolved_at?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          expired_at?: string | null
          expires_at?: string
          license_number?: string
          resolved_at?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_license_grace_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_license_grace_settings: {
        Row: {
          grace_days: number
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          grace_days?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          grace_days?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      broker_license_verifications: {
        Row: {
          account_name_before_verification: string | null
          license_number: string
          registry_holder_name: string
          source_updated_at: string
          source_url: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          account_name_before_verification?: string | null
          license_number: string
          registry_holder_name: string
          source_updated_at: string
          source_url: string
          user_id: string
          verified_at?: string
        }
        Update: {
          account_name_before_verification?: string | null
          license_number?: string
          registry_holder_name?: string
          source_updated_at?: string
          source_url?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      broker_outreach_events: {
        Row: {
          broker_id: string
          created_at: string
          detail: NonNullable<Json>
          event_key: string
          id: string
          kind: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          created_at?: string
          detail?: NonNullable<Json>
          event_key: string
          id?: string
          kind: string
          workspace_owner_id: string
        }
        Update: {
          broker_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          event_key?: string
          id?: string
          kind?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_outreach_events_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "broker_outreach_journeys"
            referencedColumns: ["broker_id"]
          },
        ]
      }
      broker_outreach_journeys: {
        Row: {
          broker_id: string
          call_consent_at: string | null
          call_due_at: string | null
          call_provider: string | null
          call_provider_id: string | null
          call_status: string
          cancel_requested_at: string | null
          consent_note: string | null
          created_by: string
          enabled: boolean
          first_otp_login_at: string | null
          interested_at: string | null
          last_error: string | null
          message_consent_at: string | null
          opted_out_at: string | null
          otp_verified_at: string | null
          otp_verified_phone: string | null
          outreach_channel: string | null
          outreach_message_id: string | null
          run_started_at: string | null
          stage: string
          updated_at: string
          voice_message_id: string | null
          voice_status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          call_consent_at?: string | null
          call_due_at?: string | null
          call_provider?: string | null
          call_provider_id?: string | null
          call_status?: string
          cancel_requested_at?: string | null
          consent_note?: string | null
          created_by: string
          enabled?: boolean
          first_otp_login_at?: string | null
          interested_at?: string | null
          last_error?: string | null
          message_consent_at?: string | null
          opted_out_at?: string | null
          otp_verified_at?: string | null
          otp_verified_phone?: string | null
          outreach_channel?: string | null
          outreach_message_id?: string | null
          run_started_at?: string | null
          stage?: string
          updated_at?: string
          voice_message_id?: string | null
          voice_status?: string
          workspace_owner_id: string
        }
        Update: {
          broker_id?: string
          call_consent_at?: string | null
          call_due_at?: string | null
          call_provider?: string | null
          call_provider_id?: string | null
          call_status?: string
          cancel_requested_at?: string | null
          consent_note?: string | null
          created_by?: string
          enabled?: boolean
          first_otp_login_at?: string | null
          interested_at?: string | null
          last_error?: string | null
          message_consent_at?: string | null
          opted_out_at?: string | null
          otp_verified_at?: string | null
          otp_verified_phone?: string | null
          outreach_channel?: string | null
          outreach_message_id?: string | null
          run_started_at?: string | null
          stage?: string
          updated_at?: string
          voice_message_id?: string | null
          voice_status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_outreach_journeys_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_outreach_journeys_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_outreach_recovery_jobs: {
        Row: {
          attempts: number
          context_id: string | null
          created_at: string
          due_at: string
          invitation_at: string | null
          job_key: string
          kind: string
          last_error: string | null
          phone: string | null
          provider_message_id: string | null
          response_received_at: string | null
          sender_owner_id: string | null
          source_message_id: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          context_id?: string | null
          created_at?: string
          due_at: string
          invitation_at?: string | null
          job_key: string
          kind: string
          last_error?: string | null
          phone?: string | null
          provider_message_id?: string | null
          response_received_at?: string | null
          sender_owner_id?: string | null
          source_message_id?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          context_id?: string | null
          created_at?: string
          due_at?: string
          invitation_at?: string | null
          job_key?: string
          kind?: string
          last_error?: string | null
          phone?: string | null
          provider_message_id?: string | null
          response_received_at?: string | null
          sender_owner_id?: string | null
          source_message_id?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_outreach_recovery_jobs_context_id_fkey"
            columns: ["context_id"]
            isOneToOne: false
            referencedRelation: "rita_call_contexts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_outreach_recovery_jobs_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_referrals: {
        Row: {
          channel: string
          closed_at: string | null
          commission_split_pct: number | null
          created_at: string
          delivery_meta: NonNullable<Json>
          delivery_status: string
          direction: string
          id: string
          lead_id: string | null
          listing_id: string | null
          message_body: string | null
          notes: string | null
          partner_broker_id: string | null
          partner_email: string | null
          partner_name: string
          partner_phone: string | null
          recipient_user_id: string | null
          responded_at: string | null
          sender_user_id: string
          status: string
          subject_kind: string
          subject_label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          closed_at?: string | null
          commission_split_pct?: number | null
          created_at?: string
          delivery_meta?: NonNullable<Json>
          delivery_status?: string
          direction: string
          id?: string
          lead_id?: string | null
          listing_id?: string | null
          message_body?: string | null
          notes?: string | null
          partner_broker_id?: string | null
          partner_email?: string | null
          partner_name: string
          partner_phone?: string | null
          recipient_user_id?: string | null
          responded_at?: string | null
          sender_user_id: string
          status?: string
          subject_kind: string
          subject_label: string
          updated_at?: string
        }
        Update: {
          channel?: string
          closed_at?: string | null
          commission_split_pct?: number | null
          created_at?: string
          delivery_meta?: NonNullable<Json>
          delivery_status?: string
          direction?: string
          id?: string
          lead_id?: string | null
          listing_id?: string | null
          message_body?: string | null
          notes?: string | null
          partner_broker_id?: string | null
          partner_email?: string | null
          partner_name?: string
          partner_phone?: string | null
          recipient_user_id?: string | null
          responded_at?: string | null
          sender_user_id?: string
          status?: string
          subject_kind?: string
          subject_label?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_referrals_partner_broker_id_fkey"
            columns: ["partner_broker_id"]
            isOneToOne: false
            referencedRelation: "partner_brokers"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_registry_batch_items: {
        Row: {
          attempts: number
          batch_id: string
          broker_id: string
          created_at: string
          id: string
          license_number: string | null
          next_attempt_at: string
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id: string
          broker_id: string
          created_at?: string
          id?: string
          license_number?: string | null
          next_attempt_at?: string
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          batch_id?: string
          broker_id?: string
          created_at?: string
          id?: string
          license_number?: string | null
          next_attempt_at?: string
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_registry_batch_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "broker_registry_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_registry_batch_items_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_registry_batches: {
        Row: {
          created_at: string
          created_by: string
          id: string
          lease_token: string | null
          lease_until: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_registry_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_registry_no_matches: {
        Row: {
          broker_id: string
          checked_at: string
          checked_by: string
          license_number: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          checked_at?: string
          checked_by: string
          license_number: string
          workspace_owner_id?: string | null
        }
        Update: {
          broker_id?: string
          checked_at?: string
          checked_by?: string
          license_number?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "broker_registry_no_matches_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_registry_no_matches_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_role_suspensions: {
        Row: {
          reason: string
          role: Database["public"]["Enums"]["app_role"]
          suspended_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          reason?: string
          role: Database["public"]["Enums"]["app_role"]
          suspended_at?: string
          user_id: string
        }
        Update: {
          reason?: string
          role?: Database["public"]["Enums"]["app_role"]
          suspended_at?: string
          user_id?: string
        }
        Relationships: []
      }
      broker_sms_verifications: {
        Row: {
          phone_number: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          phone_number: string
          user_id: string
          verified_at?: string
        }
        Update: {
          phone_number?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      broker_template_approval_cache: {
        Row: {
          body_text: string
          checked_at: string
          language: string
          status: string
          template_name: string
          waba_id: string
        }
        ComputedFields: never
        Insert: {
          body_text: string
          checked_at?: string
          language: string
          status: string
          template_name: string
          waba_id: string
        }
        Update: {
          body_text?: string
          checked_at?: string
          language?: string
          status?: string
          template_name?: string
          waba_id?: string
        }
        Relationships: []
      }
      broker_upgrade_requests: {
        Row: {
          certificate_check_id: string | null
          certificate_name: string | null
          certificate_path: string | null
          created_at: string
          id: string
          license_number: string
          registry_holder_name: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          user_id: string
          whatsapp_notified_status: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_check_id?: string | null
          certificate_name?: string | null
          certificate_path?: string | null
          created_at?: string
          id?: string
          license_number: string
          registry_holder_name?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          user_id: string
          whatsapp_notified_status?: string | null
        }
        Update: {
          certificate_check_id?: string | null
          certificate_name?: string | null
          certificate_path?: string | null
          created_at?: string
          id?: string
          license_number?: string
          registry_holder_name?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          user_id?: string
          whatsapp_notified_status?: string | null
        }
        Relationships: []
      }
      broker_wa_audit_samples: {
        Row: {
          auto: boolean
          auto_actor: string | null
          auto_outcome: string | null
          auto_resend_at: string | null
          auto_resend_error: string | null
          auto_resend_status: string | null
          auto_source_message: string | null
          broker_id: string
          checked_at: string | null
          created_at: string
          fixed_at: string | null
          found_phone: string | null
          id: string
          invite_reset_at: string | null
          job_id: string
          name_ok: boolean | null
          reply_text: string | null
          reset_invite: boolean
          result: string | null
          run_id: string
          saved_phone: string
          saved_source: string
        }
        ComputedFields: never
        Insert: {
          auto?: boolean
          auto_actor?: string | null
          auto_outcome?: string | null
          auto_resend_at?: string | null
          auto_resend_error?: string | null
          auto_resend_status?: string | null
          auto_source_message?: string | null
          broker_id: string
          checked_at?: string | null
          created_at?: string
          fixed_at?: string | null
          found_phone?: string | null
          id?: string
          invite_reset_at?: string | null
          job_id: string
          name_ok?: boolean | null
          reply_text?: string | null
          reset_invite?: boolean
          result?: string | null
          run_id: string
          saved_phone: string
          saved_source: string
        }
        Update: {
          auto?: boolean
          auto_actor?: string | null
          auto_outcome?: string | null
          auto_resend_at?: string | null
          auto_resend_error?: string | null
          auto_resend_status?: string | null
          auto_source_message?: string | null
          broker_id?: string
          checked_at?: string | null
          created_at?: string
          fixed_at?: string | null
          found_phone?: string | null
          id?: string
          invite_reset_at?: string | null
          job_id?: string
          name_ok?: boolean | null
          reply_text?: string | null
          reset_invite?: boolean
          result?: string | null
          run_id?: string
          saved_phone?: string
          saved_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_wa_audit_samples_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "broker_wa_scanner_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_wa_avatar_attempts: {
        Row: {
          attempted_at: string
          broker_id: string
          outcome: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          broker_id: string
          outcome: string
        }
        Update: {
          attempted_at?: string
          broker_id?: string
          outcome?: string
        }
        Relationships: []
      }
      broker_wa_reply_names: {
        Row: {
          broker_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          event_id: string | null
          evidence: string
          first_seen_at: string
          job_id: string | null
          name: string
          name_key: string
          review_state: string | null
          seen_at: string
          trusted: boolean
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          event_id?: string | null
          evidence: string
          first_seen_at?: string
          job_id?: string | null
          name: string
          name_key: string
          review_state?: string | null
          seen_at?: string
          trusted?: boolean
        }
        Update: {
          broker_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          event_id?: string | null
          evidence?: string
          first_seen_at?: string
          job_id?: string | null
          name?: string
          name_key?: string
          review_state?: string | null
          seen_at?: string
          trusted?: boolean
        }
        Relationships: []
      }
      broker_wa_scanner_events: {
        Row: {
          chat_id: string | null
          created_at: string
          event_at: string | null
          event_type: string
          id: string
          instance_id: string
          job_id: string | null
          message_id: string
          quoted_id: string | null
          reason: string | null
          reply_text: string | null
          sender: string | null
          status: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          chat_id?: string | null
          created_at?: string
          event_at?: string | null
          event_type: string
          id?: string
          instance_id: string
          job_id?: string | null
          message_id: string
          quoted_id?: string | null
          reason?: string | null
          reply_text?: string | null
          sender?: string | null
          status?: string
          workspace_owner_id?: string | null
        }
        Update: {
          chat_id?: string | null
          created_at?: string
          event_at?: string | null
          event_type?: string
          id?: string
          instance_id?: string
          job_id?: string | null
          message_id?: string
          quoted_id?: string | null
          reason?: string | null
          reply_text?: string | null
          sender?: string | null
          status?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "broker_wa_scanner_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "broker_wa_scanner_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_wa_scanner_jobs: {
        Row: {
          batch_id: string | null
          broker_id: string
          completed_at: string | null
          consent_at: string
          created_at: string
          created_by: string
          id: string
          instance_id: string | null
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          next_source_at: string
          prefilled_message: string | null
          provider_message_id: string | null
          provider_status: number | null
          queue_priority: number
          reply_deadline: string | null
          scanner_phone: string | null
          send_reserved_at: string | null
          send_token: string | null
          source_attempts: number
          source_url: string
          status: string
          target_phone: string | null
          updated_at: string
          verify_only: boolean
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          broker_id: string
          completed_at?: string | null
          consent_at: string
          created_at?: string
          created_by: string
          id?: string
          instance_id?: string | null
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          listing_id: string
          next_source_at?: string
          prefilled_message?: string | null
          provider_message_id?: string | null
          provider_status?: number | null
          queue_priority?: number
          reply_deadline?: string | null
          scanner_phone?: string | null
          send_reserved_at?: string | null
          send_token?: string | null
          source_attempts?: number
          source_url: string
          status?: string
          target_phone?: string | null
          updated_at?: string
          verify_only?: boolean
          workspace_owner_id: string
        }
        Update: {
          batch_id?: string | null
          broker_id?: string
          completed_at?: string | null
          consent_at?: string
          created_at?: string
          created_by?: string
          id?: string
          instance_id?: string | null
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          listing_id?: string
          next_source_at?: string
          prefilled_message?: string | null
          provider_message_id?: string | null
          provider_status?: number | null
          queue_priority?: number
          reply_deadline?: string | null
          scanner_phone?: string | null
          send_reserved_at?: string | null
          send_token?: string | null
          source_attempts?: number
          source_url?: string
          status?: string
          target_phone?: string | null
          updated_at?: string
          verify_only?: boolean
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_wa_scanner_jobs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "broker_whatsapp_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_wa_scanner_jobs_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_wa_scanner_jobs_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_wa_scanner_jobs_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_wa_scanner_settings: {
        Row: {
          budget_day: string | null
          config_checked_at: string | null
          connected: boolean
          daily_cap: number
          day_attempts: number
          enabled: boolean
          end_hour: number
          error_threshold: number
          id: boolean
          instance_id: string | null
          jitter_max_seconds: number
          jitter_min_seconds: number
          max_outstanding: number
          next_send_at: string | null
          pause_reason: string | null
          paused: boolean
          reconnect_after: string | null
          reconnect_lease_until: string | null
          reconnect_token: string | null
          scanner_phone: string | null
          send_errors: number
          start_hour: number
          updated_at: string
          updated_by: string | null
          webhook_errors: number
          webhook_ready: boolean
          webhook_seen_at: string | null
          worker_rejected_at: string | null
          worker_seen_at: string | null
        }
        ComputedFields: never
        Insert: {
          budget_day?: string | null
          config_checked_at?: string | null
          connected?: boolean
          daily_cap?: number
          day_attempts?: number
          enabled?: boolean
          end_hour?: number
          error_threshold?: number
          id?: boolean
          instance_id?: string | null
          jitter_max_seconds?: number
          jitter_min_seconds?: number
          max_outstanding?: number
          next_send_at?: string | null
          pause_reason?: string | null
          paused?: boolean
          reconnect_after?: string | null
          reconnect_lease_until?: string | null
          reconnect_token?: string | null
          scanner_phone?: string | null
          send_errors?: number
          start_hour?: number
          updated_at?: string
          updated_by?: string | null
          webhook_errors?: number
          webhook_ready?: boolean
          webhook_seen_at?: string | null
          worker_rejected_at?: string | null
          worker_seen_at?: string | null
        }
        Update: {
          budget_day?: string | null
          config_checked_at?: string | null
          connected?: boolean
          daily_cap?: number
          day_attempts?: number
          enabled?: boolean
          end_hour?: number
          error_threshold?: number
          id?: boolean
          instance_id?: string | null
          jitter_max_seconds?: number
          jitter_min_seconds?: number
          max_outstanding?: number
          next_send_at?: string | null
          pause_reason?: string | null
          paused?: boolean
          reconnect_after?: string | null
          reconnect_lease_until?: string | null
          reconnect_token?: string | null
          scanner_phone?: string | null
          send_errors?: number
          start_hour?: number
          updated_at?: string
          updated_by?: string | null
          webhook_errors?: number
          webhook_ready?: boolean
          webhook_seen_at?: string | null
          worker_rejected_at?: string | null
          worker_seen_at?: string | null
        }
        Relationships: []
      }
      broker_whatsapp_avatar_jobs: {
        Row: {
          attempts: number
          broker_id: string
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          status: string
          updated_at: string
          whatsapp_phone: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          broker_id: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          status?: string
          updated_at?: string
          whatsapp_phone: string
        }
        Update: {
          attempts?: number
          broker_id?: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          status?: string
          updated_at?: string
          whatsapp_phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_whatsapp_avatar_jobs_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_whatsapp_batches: {
        Row: {
          created_at: string
          created_by: string
          enqueue_finished: boolean
          id: string
          persistent: boolean
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          enqueue_finished?: boolean
          id?: string
          persistent?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          enqueue_finished?: boolean
          id?: string
          persistent?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_whatsapp_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_whatsapp_contacts: {
        Row: {
          broker_id: string
          discovered_at: string
          source_url: string
          whatsapp_link: string
          whatsapp_phone: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          broker_id: string
          discovered_at?: string
          source_url: string
          whatsapp_link: string
          whatsapp_phone: string
          workspace_owner_id: string
        }
        Update: {
          broker_id?: string
          discovered_at?: string
          source_url?: string
          whatsapp_link?: string
          whatsapp_phone?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_whatsapp_contacts_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_whatsapp_contacts_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_whatsapp_jobs: {
        Row: {
          attempts: number
          batch_id: string | null
          broker_id: string
          consent_at: string | null
          created_at: string
          created_by: string
          discovered_phone: string | null
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          message_id: string | null
          next_attempt_at: string
          outreach: boolean
          source_url: string
          status: string
          updated_at: string
          worker_id: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id?: string | null
          broker_id: string
          consent_at?: string | null
          created_at?: string
          created_by: string
          discovered_phone?: string | null
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          listing_id: string
          message_id?: string | null
          next_attempt_at?: string
          outreach?: boolean
          source_url: string
          status?: string
          updated_at?: string
          worker_id?: string | null
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          broker_id?: string
          consent_at?: string | null
          created_at?: string
          created_by?: string
          discovered_phone?: string | null
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          listing_id?: string
          message_id?: string | null
          next_attempt_at?: string
          outreach?: boolean
          source_url?: string
          status?: string
          updated_at?: string
          worker_id?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broker_whatsapp_jobs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "broker_whatsapp_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_whatsapp_jobs_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_whatsapp_jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_whatsapp_jobs_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broker_whatsapp_jobs_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broker_whatsapp_shared_numbers: {
        Row: {
          created_at: string
          reason: string
          whatsapp_phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          reason: string
          whatsapp_phone: string
        }
        Update: {
          created_at?: string
          reason?: string
          whatsapp_phone?: string
        }
        Relationships: []
      }
      budget_limits: {
        Row: {
          created_at: string
          hard_stop: boolean
          id: string
          monthly_limit: number
          service_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hard_stop?: boolean
          id?: string
          monthly_limit?: number
          service_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          hard_stop?: boolean
          id?: string
          monthly_limit?: number
          service_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      buyer_search_jobs: {
        Row: {
          buyer_name: string
          created_at: string
          criteria: NonNullable<Json>
          error: string | null
          id: string
          lead_id: string
          lease_until: string | null
          matched_count: number
          matches: NonNullable<Json>
          scanned_count: number
          sources: NonNullable<Json>
          status: string
          step: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          buyer_name?: string
          created_at?: string
          criteria: NonNullable<Json>
          error?: string | null
          id?: string
          lead_id: string
          lease_until?: string | null
          matched_count?: number
          matches?: NonNullable<Json>
          scanned_count?: number
          sources?: NonNullable<Json>
          status?: string
          step?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          buyer_name?: string
          created_at?: string
          criteria?: NonNullable<Json>
          error?: string | null
          id?: string
          lead_id?: string
          lease_until?: string | null
          matched_count?: number
          matches?: NonNullable<Json>
          scanned_count?: number
          sources?: NonNullable<Json>
          status?: string
          step?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "buyer_search_jobs_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      call_records: {
        Row: {
          callback_reason: string | null
          caller_phone: string | null
          created_at: string
          direction: string
          duration_seconds: number | null
          elevenlabs_conversation_id: string | null
          ended_at: string | null
          google_event_id: string | null
          google_event_link: string | null
          handled_by: string
          id: string
          lead_id: string | null
          metadata: Json | null
          needs_callback: boolean | null
          recording_url: string | null
          started_at: string
          status: string
          summary: string | null
          transcript: Json | null
          transcript_text: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          callback_reason?: string | null
          caller_phone?: string | null
          created_at?: string
          direction?: string
          duration_seconds?: number | null
          elevenlabs_conversation_id?: string | null
          ended_at?: string | null
          google_event_id?: string | null
          google_event_link?: string | null
          handled_by?: string
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          needs_callback?: boolean | null
          recording_url?: string | null
          started_at?: string
          status?: string
          summary?: string | null
          transcript?: Json | null
          transcript_text?: string | null
          user_id: string
        }
        Update: {
          callback_reason?: string | null
          caller_phone?: string | null
          created_at?: string
          direction?: string
          duration_seconds?: number | null
          elevenlabs_conversation_id?: string | null
          ended_at?: string | null
          google_event_id?: string | null
          google_event_link?: string | null
          handled_by?: string
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          needs_callback?: boolean | null
          recording_url?: string | null
          started_at?: string
          status?: string
          summary?: string | null
          transcript?: Json | null
          transcript_text?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_records_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_activity_queue: {
        Row: {
          activity_type: string
          attempts: number
          claim_expires_at: string | null
          claimed_by: string | null
          cloud_attempts: number
          comments_count: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          last_error: string | null
          last_synced_at: string | null
          likes_count: number
          owner_notified_at: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          publication_status: string
          runner: string
          runner_note: string | null
          scheduled_for: string
          shares_count: number
          status: string
          target_label: string | null
          target_ref: string | null
          updated_at: string
          variation_index: number | null
          variations: NonNullable<Json>
          wa_instance_id: string | null
          wa_risk_acknowledged_at: string | null
          workspace_owner_id: string
          fb_job_page_id: string | null
        }
        ComputedFields: "fb_job_page_id"
        Insert: {
          activity_type: string
          attempts?: number
          claim_expires_at?: string | null
          claimed_by?: string | null
          cloud_attempts?: number
          comments_count?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          likes_count?: number
          owner_notified_at?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          publication_status?: string
          runner?: string
          runner_note?: string | null
          scheduled_for?: string
          shares_count?: number
          status?: string
          target_label?: string | null
          target_ref?: string | null
          updated_at?: string
          variation_index?: number | null
          variations?: NonNullable<Json>
          wa_instance_id?: string | null
          wa_risk_acknowledged_at?: string | null
          workspace_owner_id: string
        }
        Update: {
          activity_type?: string
          attempts?: number
          claim_expires_at?: string | null
          claimed_by?: string | null
          cloud_attempts?: number
          comments_count?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          likes_count?: number
          owner_notified_at?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          publication_status?: string
          runner?: string
          runner_note?: string | null
          scheduled_for?: string
          shares_count?: number
          status?: string
          target_label?: string | null
          target_ref?: string | null
          updated_at?: string
          variation_index?: number | null
          variations?: NonNullable<Json>
          wa_instance_id?: string | null
          wa_risk_acknowledged_at?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      campaign_composer_sessions: {
        Row: {
          channel: string
          created_at: string
          id: string
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      campaign_followup_preferences: {
        Row: {
          campaign_key: string
          channel: string
          id: string
          identity: string
          mode: string
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_key: string
          channel: string
          id?: string
          identity?: string
          mode?: string
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          campaign_key?: string
          channel?: string
          id?: string
          identity?: string
          mode?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      campaign_logs: {
        Row: {
          campaign_name: string
          channel: string
          comment_count: number
          cost: number
          created_at: string
          failure_reason: string | null
          first_comment: string | null
          group_ids: NonNullable<Json>
          id: string
          is_archived: boolean
          lead_id: string | null
          like_count: number
          listing_id: string | null
          locked_at: string | null
          locked_by: string | null
          media_urls: NonNullable<Json>
          message_body: string | null
          metrics_updated_at: string | null
          needs_regeneration: boolean
          provider_message_id: string | null
          provider_response: NonNullable<Json>
          recipient_email: string | null
          recipient_name: string | null
          recipient_phone: string | null
          recurrence_rule: Json | null
          regen_prompt: string | null
          sent_at: string | null
          series_id: string | null
          series_index: number | null
          series_total: number | null
          share_count: number
          source_account: string | null
          status: string
          target_account_ref: string | null
          target_profile_key: string | null
          user_id: string
          view_count: number
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_name: string
          channel: string
          comment_count?: number
          cost?: number
          created_at?: string
          failure_reason?: string | null
          first_comment?: string | null
          group_ids?: NonNullable<Json>
          id?: string
          is_archived?: boolean
          lead_id?: string | null
          like_count?: number
          listing_id?: string | null
          locked_at?: string | null
          locked_by?: string | null
          media_urls?: NonNullable<Json>
          message_body?: string | null
          metrics_updated_at?: string | null
          needs_regeneration?: boolean
          provider_message_id?: string | null
          provider_response?: NonNullable<Json>
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recurrence_rule?: Json | null
          regen_prompt?: string | null
          sent_at?: string | null
          series_id?: string | null
          series_index?: number | null
          series_total?: number | null
          share_count?: number
          source_account?: string | null
          status?: string
          target_account_ref?: string | null
          target_profile_key?: string | null
          user_id: string
          view_count?: number
          workspace_owner_id?: string | null
        }
        Update: {
          campaign_name?: string
          channel?: string
          comment_count?: number
          cost?: number
          created_at?: string
          failure_reason?: string | null
          first_comment?: string | null
          group_ids?: NonNullable<Json>
          id?: string
          is_archived?: boolean
          lead_id?: string | null
          like_count?: number
          listing_id?: string | null
          locked_at?: string | null
          locked_by?: string | null
          media_urls?: NonNullable<Json>
          message_body?: string | null
          metrics_updated_at?: string | null
          needs_regeneration?: boolean
          provider_message_id?: string | null
          provider_response?: NonNullable<Json>
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          recurrence_rule?: Json | null
          regen_prompt?: string | null
          sent_at?: string | null
          series_id?: string | null
          series_index?: number | null
          series_total?: number | null
          share_count?: number
          source_account?: string | null
          status?: string
          target_account_ref?: string | null
          target_profile_key?: string | null
          user_id?: string
          view_count?: number
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      campaign_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string | null
        }
        Relationships: []
      }
      campaigns: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          name: string
          sms_body: string | null
          tag_associated: string | null
          total_clicks: number | null
          total_sent: number | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
          sms_body?: string | null
          tag_associated?: string | null
          total_clicks?: number | null
          total_sent?: number | null
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
          sms_body?: string | null
          tag_associated?: string | null
          total_clicks?: number | null
          total_sent?: number | null
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      chat_history: {
        Row: {
          content: string | null
          created_at: string | null
          id: string
          is_demo: boolean
          lead_id: string | null
          role: string | null
          sentiment: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string | null
          id?: string
          is_demo?: boolean
          lead_id?: string | null
          role?: string | null
          sentiment?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string | null
          id?: string
          is_demo?: boolean
          lead_id?: string | null
          role?: string | null
          sentiment?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_history_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_receipts: {
        Row: {
          delivered_at: string | null
          kind: string
          message_id: string
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          delivered_at?: string | null
          kind: string
          message_id: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          delivered_at?: string | null
          kind?: string
          message_id?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      city_alert_requests: {
        Row: {
          consent_at: string
          created_at: string
          error: string | null
          id: string
          phone: string
          preferences: NonNullable<Json>
          requested_city: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          consent_at?: string
          created_at?: string
          error?: string | null
          id?: string
          phone: string
          preferences?: NonNullable<Json>
          requested_city?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          consent_at?: string
          created_at?: string
          error?: string | null
          id?: string
          phone?: string
          preferences?: NonNullable<Json>
          requested_city?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      client_portal_links: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          last_viewed_at: string | null
          lead_id: string
          revoked_at: string | null
          token: string
          updated_at: string
          user_id: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          last_viewed_at?: string | null
          lead_id: string
          revoked_at?: string | null
          token: string
          updated_at?: string
          user_id: string
          view_count?: number
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          last_viewed_at?: string | null
          lead_id?: string
          revoked_at?: string | null
          token?: string
          updated_at?: string
          user_id?: string
          view_count?: number
        }
        Relationships: []
      }
      client_portal_views: {
        Row: {
          id: string
          ip_address: string | null
          link_id: string
          referrer: string | null
          user_agent: string | null
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ip_address?: string | null
          link_id: string
          referrer?: string | null
          user_agent?: string | null
          viewed_at?: string
        }
        Update: {
          id?: string
          ip_address?: string | null
          link_id?: string
          referrer?: string | null
          user_agent?: string | null
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_views_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "client_portal_links"
            referencedColumns: ["id"]
          },
        ]
      }
      cloned_voices: {
        Row: {
          created_at: string
          id: string
          name: string
          preview_url: string | null
          provider: string
          source: string
          updated_at: string
          user_id: string
          voice_gender: string | null
          voice_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          preview_url?: string | null
          provider?: string
          source?: string
          updated_at?: string
          user_id: string
          voice_gender?: string | null
          voice_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          preview_url?: string | null
          provider?: string
          source?: string
          updated_at?: string
          user_id?: string
          voice_gender?: string | null
          voice_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      closing_documents: {
        Row: {
          approval_note: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          expires_at: string
          fields: NonNullable<Json>
          id: string
          lead_id: string
          listing_id: string | null
          pdf_path: string | null
          reminder_sent_at: string | null
          sent_at: string | null
          sign_token: string
          signature_data: string | null
          signed_at: string | null
          signed_pdf_path: string | null
          signer_name: string | null
          status: string
          template_key: string
          title: string
          updated_at: string
          user_id: string
          viewed_at: string | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          expires_at?: string
          fields?: NonNullable<Json>
          id?: string
          lead_id: string
          listing_id?: string | null
          pdf_path?: string | null
          reminder_sent_at?: string | null
          sent_at?: string | null
          sign_token: string
          signature_data?: string | null
          signed_at?: string | null
          signed_pdf_path?: string | null
          signer_name?: string | null
          status?: string
          template_key: string
          title: string
          updated_at?: string
          user_id: string
          viewed_at?: string | null
          workspace_owner_id?: string | null
        }
        Update: {
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          expires_at?: string
          fields?: NonNullable<Json>
          id?: string
          lead_id?: string
          listing_id?: string | null
          pdf_path?: string | null
          reminder_sent_at?: string | null
          sent_at?: string | null
          sign_token?: string
          signature_data?: string | null
          signed_at?: string | null
          signed_pdf_path?: string | null
          signer_name?: string | null
          status?: string
          template_key?: string
          title?: string
          updated_at?: string
          user_id?: string
          viewed_at?: string | null
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      cloud_poster_runs: {
        Row: {
          deferred: number
          dispatched: number
          failed: number
          id: string
          note: string | null
          processed: number
          ran_at: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          deferred?: number
          dispatched?: number
          failed?: number
          id?: string
          note?: string | null
          processed?: number
          ran_at?: string
          workspace_owner_id?: string | null
        }
        Update: {
          deferred?: number
          dispatched?: number
          failed?: number
          id?: string
          note?: string | null
          processed?: number
          ran_at?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      community_chat_groups: {
        Row: {
          created_at: string
          description: string
          id: string
          kind: string
          name: string
          owner_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          kind?: string
          name: string
          owner_id: string
          workspace_owner_id?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          kind?: string
          name?: string
          owner_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_chat_groups_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          recipient_id: string
          sender_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          recipient_id: string
          sender_id: string
          workspace_owner_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          recipient_id?: string
          sender_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_chat_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_conversation_settings: {
        Row: {
          autopilot: boolean
          hidden_at: string | null
          kind: string
          target_id: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          autopilot?: boolean
          hidden_at?: string | null
          kind: string
          target_id: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          autopilot?: boolean
          hidden_at?: string | null
          kind?: string
          target_id?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_conversation_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_deal_terms: {
        Row: {
          created_at: string
          created_by: string
          id: string
          my_share_percent: number | null
          peer_id: string
          property_reference: string | null
          terms: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          my_share_percent?: number | null
          peer_id: string
          property_reference?: string | null
          terms: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          my_share_percent?: number | null
          peer_id?: string
          property_reference?: string | null
          terms?: string
        }
        Relationships: []
      }
      community_group_members: {
        Row: {
          group_id: string
          joined_at: string
          last_read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          joined_at?: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "community_chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_group_messages: {
        Row: {
          content: string
          created_at: string
          group_id: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          group_id: string
          id?: string
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string
          group_id?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_group_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "community_chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_group_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      contact_submissions: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          lead_id: string | null
          message: string | null
          phone_number: string
          status: string | null
          tag: string | null
          updated_at: string
          wa_sent: boolean | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          lead_id?: string | null
          message?: string | null
          phone_number: string
          status?: string | null
          tag?: string | null
          updated_at?: string
          wa_sent?: boolean | null
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          lead_id?: string | null
          message?: string | null
          phone_number?: string
          status?: string | null
          tag?: string | null
          updated_at?: string
          wa_sent?: boolean | null
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_submissions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_suppressions: {
        Row: {
          created_at: string
          created_by: string | null
          full_name: string | null
          lift_confirmation: string | null
          lifted_at: string | null
          lifted_by: string | null
          phone: string
          phone_key: string
          reason: string
          source_message_id: string | null
          source_text: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          full_name?: string | null
          lift_confirmation?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          phone: string
          phone_key: string
          reason?: string
          source_message_id?: string | null
          source_text?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          full_name?: string | null
          lift_confirmation?: string | null
          lifted_at?: string | null
          lifted_by?: string | null
          phone?: string
          phone_key?: string
          reason?: string
          source_message_id?: string | null
          source_text?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      credit_conversion_settings: {
        Row: {
          credits_per_ils: number
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          credits_per_ils?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          credits_per_ils?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      credit_transactions: {
        Row: {
          actor_id: string | null
          amount_ils: number
          created_at: string
          details: Json | null
          id: string
          note: string | null
          reference_id: string | null
          type: string
          user_id: string
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          amount_ils: number
          created_at?: string
          details?: Json | null
          id?: string
          note?: string | null
          reference_id?: string | null
          type: string
          user_id: string
          wallet_id: string
        }
        Update: {
          actor_id?: string | null
          amount_ils?: number
          created_at?: string
          details?: Json | null
          id?: string
          note?: string | null
          reference_id?: string | null
          type?: string
          user_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "credit_wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_wallets: {
        Row: {
          balance_ils: number
          created_at: string
          daily_bonus_day: string | null
          daily_bonus_ils: number
          frozen: boolean
          id: string
          lock_reason: string | null
          locked_at: string | null
          updated_at: string
          user_id: string
          welcome_bonus_ils: number
        }
        ComputedFields: never
        Insert: {
          balance_ils?: number
          created_at?: string
          daily_bonus_day?: string | null
          daily_bonus_ils?: number
          frozen?: boolean
          id?: string
          lock_reason?: string | null
          locked_at?: string | null
          updated_at?: string
          user_id: string
          welcome_bonus_ils?: number
        }
        Update: {
          balance_ils?: number
          created_at?: string
          daily_bonus_day?: string | null
          daily_bonus_ils?: number
          frozen?: boolean
          id?: string
          lock_reason?: string | null
          locked_at?: string | null
          updated_at?: string
          user_id?: string
          welcome_bonus_ils?: number
        }
        Relationships: []
      }
      crisis_alerts: {
        Row: {
          affected_segment: string | null
          affected_topic: string | null
          coordinated_attack_score: number
          created_at: string
          id: string
          negative_count: number
          notification_result: NonNullable<Json>
          notified_whatsapp: boolean
          resolved_at: string | null
          response_options: NonNullable<Json>
          severity: string
          source_platform: string
          source_url: string | null
          status: string
          summary: string
          title: string
          trigger_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          affected_segment?: string | null
          affected_topic?: string | null
          coordinated_attack_score?: number
          created_at?: string
          id?: string
          negative_count?: number
          notification_result?: NonNullable<Json>
          notified_whatsapp?: boolean
          resolved_at?: string | null
          response_options?: NonNullable<Json>
          severity?: string
          source_platform?: string
          source_url?: string | null
          status?: string
          summary: string
          title: string
          trigger_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          affected_segment?: string | null
          affected_topic?: string | null
          coordinated_attack_score?: number
          created_at?: string
          id?: string
          negative_count?: number
          notification_result?: NonNullable<Json>
          notified_whatsapp?: boolean
          resolved_at?: string | null
          response_options?: NonNullable<Json>
          severity?: string
          source_platform?: string
          source_url?: string | null
          status?: string
          summary?: string
          title?: string
          trigger_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      crm_import_staging: {
        Row: {
          created_at: string
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payload: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      crm_profiles: {
        Row: {
          created_at: string
          email: string | null
          enrichment_last_run_at: string | null
          enrichment_status: string
          full_name: string
          id: string
          notes: string | null
          phone: string | null
          professional_info: NonNullable<Json>
          profile_picture_url: string | null
          profile_type: string
          social_links: NonNullable<Json>
          source: string | null
          updated_at: string
          whatsapp_checked_at: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          enrichment_last_run_at?: string | null
          enrichment_status?: string
          full_name: string
          id?: string
          notes?: string | null
          phone?: string | null
          professional_info?: NonNullable<Json>
          profile_picture_url?: string | null
          profile_type?: string
          social_links?: NonNullable<Json>
          source?: string | null
          updated_at?: string
          whatsapp_checked_at?: string | null
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          enrichment_last_run_at?: string | null
          enrichment_status?: string
          full_name?: string
          id?: string
          notes?: string | null
          phone?: string | null
          professional_info?: NonNullable<Json>
          profile_picture_url?: string | null
          profile_type?: string
          social_links?: NonNullable<Json>
          source?: string | null
          updated_at?: string
          whatsapp_checked_at?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      custom_user_groups: {
        Row: {
          created_at: string
          created_by: string
          group_name: string
          group_url: string
          id: string
          last_draft_body: string | null
          platform: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          group_name: string
          group_url: string
          id?: string
          last_draft_body?: string | null
          platform?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          group_name?: string
          group_url?: string
          id?: string
          last_draft_body?: string | null
          platform?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      deal_room_comments: {
        Row: {
          author_email: string | null
          author_id: string
          body: string
          created_at: string
          id: string
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          author_email?: string | null
          author_id: string
          body: string
          created_at?: string
          id?: string
          lead_id: string
        }
        Update: {
          author_email?: string | null
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          lead_id?: string
        }
        Relationships: []
      }
      deal_room_matches: {
        Row: {
          acknowledged_at: string | null
          broker_id: string
          created_at: string
          id: string
          lead_id: string
          listing_id: string
          match_reasons: NonNullable<Json>
          match_score: number
          status: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          broker_id: string
          created_at?: string
          id?: string
          lead_id: string
          listing_id: string
          match_reasons?: NonNullable<Json>
          match_score?: number
          status?: string
        }
        Update: {
          acknowledged_at?: string | null
          broker_id?: string
          created_at?: string
          id?: string
          lead_id?: string
          listing_id?: string
          match_reasons?: NonNullable<Json>
          match_score?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_room_matches_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_room_matches_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_accounts_archive: {
        Row: {
          deleted_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          profile: Json | null
          reason: string
          roles: string[] | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          profile?: Json | null
          reason?: string
          roles?: string[] | null
          user_id: string
        }
        Update: {
          deleted_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          profile?: Json | null
          reason?: string
          roles?: string[] | null
          user_id?: string
        }
        Relationships: []
      }
      deleted_social_posts: {
        Row: {
          channel: string
          created_at: string
          external_post_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          external_post_id: string
          workspace_owner_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          external_post_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      demo_captured_leads: {
        Row: {
          archetype: string | null
          created_at: string
          email: string | null
          engagement_score: number
          id: string
          metadata: NonNullable<Json>
          phone_number: string | null
          session_id: string | null
          value_trap_type: string
        }
        ComputedFields: never
        Insert: {
          archetype?: string | null
          created_at?: string
          email?: string | null
          engagement_score?: number
          id?: string
          metadata?: NonNullable<Json>
          phone_number?: string | null
          session_id?: string | null
          value_trap_type?: string
        }
        Update: {
          archetype?: string | null
          created_at?: string
          email?: string | null
          engagement_score?: number
          id?: string
          metadata?: NonNullable<Json>
          phone_number?: string | null
          session_id?: string | null
          value_trap_type?: string
        }
        Relationships: []
      }
      demo_link_events: {
        Row: {
          code: string
          created_at: string
          duration_ms: number
          id: number
          kind: string
          path: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          duration_ms?: number
          id?: number
          kind: string
          path?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          duration_ms?: number
          id?: number
          kind?: string
          path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_link_events_code_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "demo_links"
            referencedColumns: ["code"]
          },
        ]
      }
      demo_links: {
        Row: {
          code: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "demo_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_requests: {
        Row: {
          created_at: string
          first_name: string
          google_event_id: string | null
          google_event_link: string | null
          id: string
          last_name: string
          lead_id: string | null
          notes: string | null
          notified_at: string | null
          phone: string
          preferred_at: string
          source: string
          status: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_name: string
          google_event_id?: string | null
          google_event_link?: string | null
          id?: string
          last_name: string
          lead_id?: string | null
          notes?: string | null
          notified_at?: string | null
          phone: string
          preferred_at: string
          source?: string
          status?: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          first_name?: string
          google_event_id?: string | null
          google_event_link?: string | null
          id?: string
          last_name?: string
          lead_id?: string | null
          notes?: string | null
          notified_at?: string | null
          phone?: string
          preferred_at?: string
          source?: string
          status?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_requests_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_sessions: {
        Row: {
          archetype: string | null
          current_route: string
          first_seen_at: string
          id: string
          last_seen_at: string
          metadata: NonNullable<Json>
          referrer: string | null
          session_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          archetype?: string | null
          current_route?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          referrer?: string | null
          session_id: string
          user_agent?: string | null
        }
        Update: {
          archetype?: string | null
          current_route?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          referrer?: string | null
          session_id?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      demo_view_accounts: {
        Row: {
          created_at: string
          demo_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          demo_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          demo_type?: string
          user_id?: string
        }
        Relationships: []
      }
      demo_workspace_rows: {
        Row: {
          data: NonNullable<Json>
          deleted: boolean
          demo_role: string
          row_id: string
          table_name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          deleted?: boolean
          demo_role: string
          row_id: string
          table_name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          deleted?: boolean
          demo_role?: string
          row_id?: string
          table_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      deploy_function_marks: {
        Row: {
          marked_at: string
          marked_by: string | null
          name: string
          rev: string
        }
        ComputedFields: never
        Insert: {
          marked_at?: string
          marked_by?: string | null
          name: string
          rev: string
        }
        Update: {
          marked_at?: string
          marked_by?: string | null
          name?: string
          rev?: string
        }
        Relationships: []
      }
      deploy_migrations_applied: {
        Row: {
          applied_at: string
          name: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          name: string
        }
        Update: {
          applied_at?: string
          name?: string
        }
        Relationships: []
      }
      developer_import_identities: {
        Row: {
          developer_id: string | null
          identity_key: string
          lease_token: string | null
          lease_until: string | null
          updated_at: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          developer_id?: string | null
          identity_key: string
          lease_token?: string | null
          lease_until?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Update: {
          developer_id?: string | null
          identity_key?: string
          lease_token?: string | null
          lease_until?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      developer_import_jobs: {
        Row: {
          company: NonNullable<Json>
          completed_at: string | null
          created_at: string
          developer_id: string | null
          error: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          requested_by: string
          source_url: string
          stage: string
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          company?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          developer_id?: string | null
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          requested_by: string
          source_url: string
          stage?: string
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          company?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          developer_id?: string | null
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          requested_by?: string
          source_url?: string
          stage?: string
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "developer_import_jobs_developer_id_fkey"
            columns: ["developer_id"]
            isOneToOne: false
            referencedRelation: "developers"
            referencedColumns: ["id"]
          },
        ]
      }
      developer_import_pages: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          fetch_required: boolean
          id: string
          job_id: string
          kind: string
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          status: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          fetch_required?: boolean
          id?: string
          job_id: string
          kind: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
          url: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          fetch_required?: boolean
          id?: string
          job_id?: string
          kind?: string
          lease_token?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "developer_import_pages_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "developer_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      developer_projects: {
        Row: {
          address: string | null
          apartments: NonNullable<Json>
          available_units: number | null
          city: string | null
          commission_config: NonNullable<Json>
          created_at: string
          delivery_date: string | null
          description: string | null
          developer_id: string
          id: string
          image_url: string | null
          images: NonNullable<Json>
          is_public: boolean
          marketing_company_id: string | null
          name: string
          neighborhood: string | null
          price_from: number | null
          source_details: NonNullable<Json>
          source_project_id: string | null
          source_status: string | null
          source_url: string | null
          status: string
          timeline: NonNullable<Json>
          total_units: number | null
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          apartments?: NonNullable<Json>
          available_units?: number | null
          city?: string | null
          commission_config?: NonNullable<Json>
          created_at?: string
          delivery_date?: string | null
          description?: string | null
          developer_id: string
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          is_public?: boolean
          marketing_company_id?: string | null
          name: string
          neighborhood?: string | null
          price_from?: number | null
          source_details?: NonNullable<Json>
          source_project_id?: string | null
          source_status?: string | null
          source_url?: string | null
          status?: string
          timeline?: NonNullable<Json>
          total_units?: number | null
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          address?: string | null
          apartments?: NonNullable<Json>
          available_units?: number | null
          city?: string | null
          commission_config?: NonNullable<Json>
          created_at?: string
          delivery_date?: string | null
          description?: string | null
          developer_id?: string
          id?: string
          image_url?: string | null
          images?: NonNullable<Json>
          is_public?: boolean
          marketing_company_id?: string | null
          name?: string
          neighborhood?: string | null
          price_from?: number | null
          source_details?: NonNullable<Json>
          source_project_id?: string | null
          source_status?: string | null
          source_url?: string | null
          status?: string
          timeline?: NonNullable<Json>
          total_units?: number | null
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "developer_projects_developer_id_fkey"
            columns: ["developer_id"]
            isOneToOne: false
            referencedRelation: "developers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "developer_projects_marketing_company_id_fkey"
            columns: ["marketing_company_id"]
            isOneToOne: false
            referencedRelation: "marketing_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      developers: {
        Row: {
          commission_config: NonNullable<Json>
          company_name: string
          contact_gender: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          first_project_name: string | null
          first_project_units: number | null
          id: string
          last_synced_at: string | null
          logo_url: string | null
          marketing_company_id: string | null
          owner_user_id: string | null
          phone: string | null
          source_url: string | null
          updated_at: string
          workspace_owner_id: string
          yad2_total_projects: number | null
        }
        ComputedFields: never
        Insert: {
          commission_config?: NonNullable<Json>
          company_name: string
          contact_gender?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          first_project_name?: string | null
          first_project_units?: number | null
          id?: string
          last_synced_at?: string | null
          logo_url?: string | null
          marketing_company_id?: string | null
          owner_user_id?: string | null
          phone?: string | null
          source_url?: string | null
          updated_at?: string
          workspace_owner_id: string
          yad2_total_projects?: number | null
        }
        Update: {
          commission_config?: NonNullable<Json>
          company_name?: string
          contact_gender?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          first_project_name?: string | null
          first_project_units?: number | null
          id?: string
          last_synced_at?: string | null
          logo_url?: string | null
          marketing_company_id?: string | null
          owner_user_id?: string | null
          phone?: string | null
          source_url?: string | null
          updated_at?: string
          workspace_owner_id?: string
          yad2_total_projects?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "developers_marketing_company_id_fkey"
            columns: ["marketing_company_id"]
            isOneToOne: false
            referencedRelation: "marketing_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      distribution_funnel_items: {
        Row: {
          added_by: string
          blocked_reason: string | null
          created_at: string
          id: string
          listing_id: string
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          added_by: string
          blocked_reason?: string | null
          created_at?: string
          id?: string
          listing_id: string
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          added_by?: string
          blocked_reason?: string | null
          created_at?: string
          id?: string
          listing_id?: string
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "distribution_funnel_items_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      drip_campaigns: {
        Row: {
          channel: string
          created_at: string
          daily_limit: number
          id: string
          label: string
          metadata: NonNullable<Json>
          scheduled_item_id: string | null
          send_window_end: string
          send_window_start: string
          sent_count: number
          stagger_max_minutes: number
          stagger_min_minutes: number
          status: string
          total_recipients: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          daily_limit?: number
          id?: string
          label: string
          metadata?: NonNullable<Json>
          scheduled_item_id?: string | null
          send_window_end?: string
          send_window_start?: string
          sent_count?: number
          stagger_max_minutes?: number
          stagger_min_minutes?: number
          status?: string
          total_recipients?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          daily_limit?: number
          id?: string
          label?: string
          metadata?: NonNullable<Json>
          scheduled_item_id?: string | null
          send_window_end?: string
          send_window_start?: string
          sent_count?: number
          stagger_max_minutes?: number
          stagger_min_minutes?: number
          status?: string
          total_recipients?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drip_campaigns_scheduled_item_id_fkey"
            columns: ["scheduled_item_id"]
            isOneToOne: false
            referencedRelation: "scheduled_items"
            referencedColumns: ["id"]
          },
        ]
      }
      dynamic_qr_codes: {
        Row: {
          id: string
          last_scanned_at: string | null
          name: string
          qr_destination_url: string
          total_scans: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_scanned_at?: string | null
          name: string
          qr_destination_url: string
          total_scans?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          last_scanned_at?: string | null
          name?: string
          qr_destination_url?: string
          total_scans?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      dynamic_qr_config: {
        Row: {
          id: number
          last_scanned_at: string | null
          qr_destination_url: string
          total_scans: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: number
          last_scanned_at?: string | null
          qr_destination_url: string
          total_scans?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          last_scanned_at?: string | null
          qr_destination_url?: string
          total_scans?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      email_login_otps: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          request_nonce_hash: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          request_nonce_hash?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          request_nonce_hash?: string | null
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      engagement_events: {
        Row: {
          ai_action: string
          ai_reply_text: string | null
          created_at: string
          external_id: string | null
          external_post_id: string | null
          id: string
          inbound_text: string | null
          is_archived: boolean
          lead_id: string | null
          metadata: NonNullable<Json>
          platform: string
          sender_handle: string | null
          sentiment: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_action?: string
          ai_reply_text?: string | null
          created_at?: string
          external_id?: string | null
          external_post_id?: string | null
          id?: string
          inbound_text?: string | null
          is_archived?: boolean
          lead_id?: string | null
          metadata?: NonNullable<Json>
          platform: string
          sender_handle?: string | null
          sentiment?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_action?: string
          ai_reply_text?: string | null
          created_at?: string
          external_id?: string | null
          external_post_id?: string | null
          id?: string
          inbound_text?: string | null
          is_archived?: boolean
          lead_id?: string | null
          metadata?: NonNullable<Json>
          platform?: string
          sender_handle?: string | null
          sentiment?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "engagement_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      engagement_message_log: {
        Row: {
          created_at: string
          dedupe_key: string
          error: string | null
          id: string
          job_name: string
          lead_id: string | null
          message: string | null
          phone_number: string | null
          status: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          error?: string | null
          id?: string
          job_name: string
          lead_id?: string | null
          message?: string | null
          phone_number?: string | null
          status?: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          error?: string | null
          id?: string
          job_name?: string
          lead_id?: string | null
          message?: string | null
          phone_number?: string | null
          status?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "engagement_message_log_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      error_logs: {
        Row: {
          context: Json | null
          created_at: string
          id: string
          message: string
          severity: string
          source: string
          stack: string | null
          url: string | null
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string
          id?: string
          message: string
          severity?: string
          source: string
          stack?: string | null
          url?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string
          id?: string
          message?: string
          severity?: string
          source?: string
          stack?: string | null
          url?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      escalation_alerts: {
        Row: {
          acknowledged_at: string | null
          channel: string
          created_at: string
          id: string
          lead_id: string | null
          lead_message: string
          metadata: NonNullable<Json>
          notification_result: NonNullable<Json>
          notified_agent: boolean
          resolved_at: string | null
          severity: string
          status: string
          trigger_category: string
          trigger_keywords: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          channel?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          lead_message: string
          metadata?: NonNullable<Json>
          notification_result?: NonNullable<Json>
          notified_agent?: boolean
          resolved_at?: string | null
          severity?: string
          status?: string
          trigger_category: string
          trigger_keywords?: string[]
          user_id: string
        }
        Update: {
          acknowledged_at?: string | null
          channel?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          lead_message?: string
          metadata?: NonNullable<Json>
          notification_result?: NonNullable<Json>
          notified_agent?: boolean
          resolved_at?: string | null
          severity?: string
          status?: string
          trigger_category?: string
          trigger_keywords?: string[]
          user_id?: string
        }
        Relationships: []
      }
      extension_pairings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          label: string | null
          last_seen_at: string | null
          revoked_at: string | null
          token: string
          updated_at: string
          user_agent: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          last_seen_at?: string | null
          revoked_at?: string | null
          token: string
          updated_at?: string
          user_agent?: string | null
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          last_seen_at?: string | null
          revoked_at?: string | null
          token?: string
          updated_at?: string
          user_agent?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_account_post_attempts: {
        Row: {
          attempted_at: string
          error: string | null
          id: string
          job_id: string
          outcome: string
          page_id: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          error?: string | null
          id?: string
          job_id: string
          outcome?: string
          page_id?: string | null
          workspace_owner_id: string
        }
        Update: {
          attempted_at?: string
          error?: string | null
          id?: string
          job_id?: string
          outcome?: string
          page_id?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_cloud_sessions: {
        Row: {
          cookies_encrypted: string | null
          created_at: string
          expires_at: string | null
          id: string
          last_error: string | null
          last_verified_at: string | null
          remote_profile_id: string | null
          status: string
          updated_at: string
          user_agent: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          cookies_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_error?: string | null
          last_verified_at?: string | null
          remote_profile_id?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
          workspace_owner_id: string
        }
        Update: {
          cookies_encrypted?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_error?: string | null
          last_verified_at?: string | null
          remote_profile_id?: string | null
          status?: string
          updated_at?: string
          user_agent?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_comment_drafts: {
        Row: {
          comment_id: string
          created_at: string
          draft_index: number
          draft_text: string
          id: string
          is_simulation: boolean
          model: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          draft_index: number
          draft_text: string
          id?: string
          is_simulation?: boolean
          model?: string | null
        }
        Update: {
          comment_id?: string
          created_at?: string
          draft_index?: number
          draft_text?: string
          id?: string
          is_simulation?: boolean
          model?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fb_comment_drafts_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fb_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_comment_replies: {
        Row: {
          comment_id: string
          final_text: string
          id: string
          kb_document_id: string | null
          meta_reply_id: string | null
          meta_response: Json | null
          mode: string
          posted_at: string
          posted_by: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          final_text: string
          id?: string
          kb_document_id?: string | null
          meta_reply_id?: string | null
          meta_response?: Json | null
          mode: string
          posted_at?: string
          posted_by?: string | null
        }
        Update: {
          comment_id?: string
          final_text?: string
          id?: string
          kb_document_id?: string | null
          meta_reply_id?: string | null
          meta_response?: Json | null
          mode?: string
          posted_at?: string
          posted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fb_comment_replies_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "fb_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_comments: {
        Row: {
          author_fb_id: string | null
          author_name: string | null
          ayr_comment_id: string
          comment_text: string
          fetched_at: string
          historical_reply_text: string | null
          id: string
          is_historical_replied: boolean
          likes_count: number
          parent_comment_id: string | null
          post_id: string
          posted_at: string | null
          raw: Json | null
          shares_count: number
          status: string
        }
        ComputedFields: never
        Insert: {
          author_fb_id?: string | null
          author_name?: string | null
          ayr_comment_id: string
          comment_text?: string
          fetched_at?: string
          historical_reply_text?: string | null
          id?: string
          is_historical_replied?: boolean
          likes_count?: number
          parent_comment_id?: string | null
          post_id: string
          posted_at?: string | null
          raw?: Json | null
          shares_count?: number
          status?: string
        }
        Update: {
          author_fb_id?: string | null
          author_name?: string | null
          ayr_comment_id?: string
          comment_text?: string
          fetched_at?: string
          historical_reply_text?: string | null
          id?: string
          is_historical_replied?: boolean
          likes_count?: number
          parent_comment_id?: string | null
          post_id?: string
          posted_at?: string | null
          raw?: Json | null
          shares_count?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "fb_engagement_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_engagement_posts: {
        Row: {
          created_at: string
          fb_post_id: string
          id: string
          label: string | null
          last_synced_at: string | null
          post_url: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fb_post_id: string
          id?: string
          label?: string | null
          last_synced_at?: string | null
          post_url: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          fb_post_id?: string
          id?: string
          label?: string | null
          last_synced_at?: string | null
          post_url?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      fb_engagement_settings: {
        Row: {
          mode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          mode?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fb_group_fetch_jobs: {
        Row: {
          claim_expires_at: string | null
          claimed_at: string | null
          created_at: string
          error: string | null
          groups: Json | null
          id: string
          query: string
          requested_by: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          claim_expires_at?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          groups?: Json | null
          id?: string
          query: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          claim_expires_at?: string | null
          claimed_at?: string | null
          created_at?: string
          error?: string | null
          groups?: Json | null
          id?: string
          query?: string
          requested_by?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_group_join_jobs: {
        Row: {
          attempts: number
          available_at: string
          claim_expires_at: string | null
          created_at: string
          dispatch_token: string
          group_row_id: string
          id: string
          last_error: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          claim_expires_at?: string | null
          created_at?: string
          dispatch_token?: string
          group_row_id: string
          id?: string
          last_error?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          available_at?: string
          claim_expires_at?: string | null
          created_at?: string
          dispatch_token?: string
          group_row_id?: string
          id?: string
          last_error?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_group_join_jobs_group_row_id_fkey"
            columns: ["group_row_id"]
            isOneToOne: true
            referencedRelation: "fb_user_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_group_post_log: {
        Row: {
          created_at: string
          group_id: string
          id: string
          post_count: number
          posted_on: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          post_count?: number
          posted_on?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          post_count?: number
          posted_on?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_monitor_attributions: {
        Row: {
          match_id: string
          matched_keywords: string[]
          rule_id: string
          run_id: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          match_id: string
          matched_keywords?: string[]
          rule_id: string
          run_id?: string | null
          workspace_owner_id: string
        }
        Update: {
          match_id?: string
          matched_keywords?: string[]
          rule_id?: string
          run_id?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_monitor_attributions_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fb_monitor_attributions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fb_monitor_attributions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_monitor_matches: {
        Row: {
          author_id: string | null
          author_name: string | null
          content: string
          created_at: string
          draft_message: string | null
          draft_version: number
          external_id: string
          group_name: string | null
          id: string
          last_error: string | null
          lead_id: string | null
          matched_keywords: string[]
          mode: string
          next_step: string | null
          permalink: string | null
          post_title: string | null
          post_url: string | null
          reason: string | null
          recommended_action: string
          rule_id: string | null
          sequence_step: number
          source_kind: string
          status: string
          thread_id: string | null
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: string | null
          content?: string
          created_at?: string
          draft_message?: string | null
          draft_version?: number
          external_id: string
          group_name?: string | null
          id?: string
          last_error?: string | null
          lead_id?: string | null
          matched_keywords?: string[]
          mode?: string
          next_step?: string | null
          permalink?: string | null
          post_title?: string | null
          post_url?: string | null
          reason?: string | null
          recommended_action: string
          rule_id?: string | null
          sequence_step?: number
          source_kind?: string
          status?: string
          thread_id?: string | null
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          content?: string
          created_at?: string
          draft_message?: string | null
          draft_version?: number
          external_id?: string
          group_name?: string | null
          id?: string
          last_error?: string | null
          lead_id?: string | null
          matched_keywords?: string[]
          mode?: string
          next_step?: string | null
          permalink?: string | null
          post_title?: string | null
          post_url?: string | null
          reason?: string | null
          recommended_action?: string
          rule_id?: string | null
          sequence_step?: number
          source_kind?: string
          status?: string
          thread_id?: string | null
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_monitor_matches_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_monitor_outbox: {
        Row: {
          body: string
          channel: string
          created_at: string
          dispatch_token: string
          draft_version: number
          error: string | null
          id: string
          match_id: string
          request_key: string
          requested_by: string | null
          sent_at: string | null
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          created_at?: string
          dispatch_token?: string
          draft_version: number
          error?: string | null
          id?: string
          match_id: string
          request_key: string
          requested_by?: string | null
          sent_at?: string | null
          status?: string
          workspace_owner_id: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          dispatch_token?: string
          draft_version?: number
          error?: string | null
          id?: string
          match_id?: string
          request_key?: string
          requested_by?: string | null
          sent_at?: string | null
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_monitor_outbox_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_monitor_rules: {
        Row: {
          allow_public_reply: boolean
          auto_messenger: boolean
          budget_max: number | null
          budget_min: number | null
          cities: string[]
          created_at: string
          deal_type: string
          enabled: boolean
          exclude_keywords: string[]
          extra_group_ids: string[]
          group_scope: string
          id: string
          intent: string
          keywords: string[]
          name: string
          page_ids: string[]
          scan_days: number
          scan_scope: string
          treatment: string
          updated_at: string
          whatsapp_after_turns: number
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          allow_public_reply?: boolean
          auto_messenger?: boolean
          budget_max?: number | null
          budget_min?: number | null
          cities?: string[]
          created_at?: string
          deal_type?: string
          enabled?: boolean
          exclude_keywords?: string[]
          extra_group_ids?: string[]
          group_scope?: string
          id?: string
          intent?: string
          keywords?: string[]
          name?: string
          page_ids?: string[]
          scan_days?: number
          scan_scope?: string
          treatment?: string
          updated_at?: string
          whatsapp_after_turns?: number
          workspace_owner_id: string
        }
        Update: {
          allow_public_reply?: boolean
          auto_messenger?: boolean
          budget_max?: number | null
          budget_min?: number | null
          cities?: string[]
          created_at?: string
          deal_type?: string
          enabled?: boolean
          exclude_keywords?: string[]
          extra_group_ids?: string[]
          group_scope?: string
          id?: string
          intent?: string
          keywords?: string[]
          name?: string
          page_ids?: string[]
          scan_days?: number
          scan_scope?: string
          treatment?: string
          updated_at?: string
          whatsapp_after_turns?: number
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_monitor_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          dispatch_token: string
          error: string | null
          found_count: number
          id: string
          requested_by: string
          rule_id: string | null
          rule_snapshot: NonNullable<Json>
          status: string
          targets: NonNullable<Json>
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          dispatch_token?: string
          error?: string | null
          found_count?: number
          id?: string
          requested_by: string
          rule_id?: string | null
          rule_snapshot: NonNullable<Json>
          status?: string
          targets: NonNullable<Json>
          workspace_owner_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          dispatch_token?: string
          error?: string | null
          found_count?: number
          id?: string
          requested_by?: string
          rule_id?: string | null
          rule_snapshot?: NonNullable<Json>
          status?: string
          targets?: NonNullable<Json>
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_monitor_runs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_monitor_turns: {
        Row: {
          content: string
          created_at: string
          direction: string
          external_id: string
          id: string
          match_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          direction: string
          external_id: string
          id?: string
          match_id: string
          workspace_owner_id: string
        }
        Update: {
          content?: string
          created_at?: string
          direction?: string
          external_id?: string
          id?: string
          match_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fb_monitor_turns_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "fb_monitor_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      fb_personal_connections: {
        Row: {
          access_token: string | null
          connected_at: string | null
          connected_by: string | null
          created_at: string
          fb_avatar_url: string | null
          fb_user_id: string | null
          fb_user_name: string | null
          id: string
          last_error: string | null
          last_import_at: string | null
          scopes: string[]
          token_expires_at: string | null
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          fb_avatar_url?: string | null
          fb_user_id?: string | null
          fb_user_name?: string | null
          id?: string
          last_error?: string | null
          last_import_at?: string | null
          scopes?: string[]
          token_expires_at?: string | null
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          access_token?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          fb_avatar_url?: string | null
          fb_user_id?: string | null
          fb_user_name?: string | null
          id?: string
          last_error?: string | null
          last_import_at?: string | null
          scopes?: string[]
          token_expires_at?: string | null
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      fb_user_groups: {
        Row: {
          blocked_at: string | null
          blocked_reason: string | null
          cloud_checked_at: string | null
          cloud_join_state: string
          cooldown_until: string | null
          created_at: string
          fail_count: number
          group_icon: string | null
          group_id: string
          group_name: string
          group_url: string | null
          id: string
          imported_at: string
          is_administrator: boolean
          is_blocked: boolean
          is_selected: boolean
          join_status: string
          max_posts_per_day: number | null
          member_count: number | null
          membership_answers: NonNullable<Json>
          membership_requirements: NonNullable<Json>
          page_id: string | null
          page_scope: string | null
          pool_status: string
          privacy: string | null
          rules_accepted: boolean
          source: string | null
          updated_at: string
          waiting_reason: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          blocked_reason?: string | null
          cloud_checked_at?: string | null
          cloud_join_state?: string
          cooldown_until?: string | null
          created_at?: string
          fail_count?: number
          group_icon?: string | null
          group_id: string
          group_name: string
          group_url?: string | null
          id?: string
          imported_at?: string
          is_administrator?: boolean
          is_blocked?: boolean
          is_selected?: boolean
          join_status?: string
          max_posts_per_day?: number | null
          member_count?: number | null
          membership_answers?: NonNullable<Json>
          membership_requirements?: NonNullable<Json>
          page_id?: string | null
          page_scope?: never
          pool_status?: string
          privacy?: string | null
          rules_accepted?: boolean
          source?: string | null
          updated_at?: string
          waiting_reason?: string | null
          workspace_owner_id: string
        }
        Update: {
          blocked_at?: string | null
          blocked_reason?: string | null
          cloud_checked_at?: string | null
          cloud_join_state?: string
          cooldown_until?: string | null
          created_at?: string
          fail_count?: number
          group_icon?: string | null
          group_id?: string
          group_name?: string
          group_url?: string | null
          id?: string
          imported_at?: string
          is_administrator?: boolean
          is_blocked?: boolean
          is_selected?: boolean
          join_status?: string
          max_posts_per_day?: number | null
          member_count?: number | null
          membership_answers?: NonNullable<Json>
          membership_requirements?: NonNullable<Json>
          page_id?: string | null
          page_scope?: never
          pool_status?: string
          privacy?: string | null
          rules_accepted?: boolean
          source?: string | null
          updated_at?: string
          waiting_reason?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      feedback_logs: {
        Row: {
          ai_message: string
          created_at: string
          id: string
          lead_id: string | null
          metadata: NonNullable<Json>
          rating: string
          suggested_correction: string | null
          suggestion_id: string | null
          surface: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_message: string
          created_at?: string
          id?: string
          lead_id?: string | null
          metadata?: NonNullable<Json>
          rating: string
          suggested_correction?: string | null
          suggestion_id?: string | null
          surface?: string
          user_id: string
        }
        Update: {
          ai_message?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          metadata?: NonNullable<Json>
          rating?: string
          suggested_correction?: string | null
          suggestion_id?: string | null
          surface?: string
          user_id?: string
        }
        Relationships: []
      }
      global_ai_config: {
        Row: {
          id: boolean
          master_prompt: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          master_prompt?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          master_prompt?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      global_ai_documents: {
        Row: {
          chunk_count: number
          created_at: string
          created_by: string
          id: string
          raw_text: string
          source_metadata: NonNullable<Json>
          source_type: string
          storage_path: string
          title: string
        }
        ComputedFields: never
        Insert: {
          chunk_count?: number
          created_at?: string
          created_by: string
          id?: string
          raw_text: string
          source_metadata?: NonNullable<Json>
          source_type?: string
          storage_path: string
          title: string
        }
        Update: {
          chunk_count?: number
          created_at?: string
          created_by?: string
          id?: string
          raw_text?: string
          source_metadata?: NonNullable<Json>
          source_type?: string
          storage_path?: string
          title?: string
        }
        Relationships: []
      }
      green_instance_health: {
        Row: {
          alerted_at: string | null
          checked_at: string
          detail: string | null
          expires_at: string | null
          instance_id: string
          label: string | null
          problem: string | null
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          checked_at?: string
          detail?: string | null
          expires_at?: string | null
          instance_id: string
          label?: string | null
          problem?: string | null
        }
        Update: {
          alerted_at?: string | null
          checked_at?: string
          detail?: string | null
          expires_at?: string | null
          instance_id?: string
          label?: string | null
          problem?: string | null
        }
        Relationships: []
      }
      grow_lead_authorizations: {
        Row: {
          amount_ils: number
          created_at: string
          error_code: string | null
          expires_at: string | null
          id: string
          listing_id: string
          provider_reference: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ils: number
          created_at?: string
          error_code?: string | null
          expires_at?: string | null
          id?: string
          listing_id: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          amount_ils?: number
          created_at?: string
          error_code?: string | null
          expires_at?: string | null
          id?: string
          listing_id?: string
          provider_reference?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grow_lead_authorizations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grow_lead_authorizations_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grow_payment_orders: {
        Row: {
          amount_ils: number
          auto_topup: boolean
          base_amount_ils: number | null
          benefits: string
          card_mandate: boolean
          created_at: string
          customer_phone: string | null
          duration_days: number
          environment: string
          id: string
          invoice_number: string | null
          invoice_url: string | null
          mandate_at: string | null
          paid_at: string | null
          parent_order_id: string | null
          payment_method: string | null
          payment_url: string | null
          personal_account_id: string | null
          plan_code: string | null
          provider_subscription_id: string | null
          purpose: string
          status: string
          terms_accepted_at: string | null
          title: string
          transaction_id: string | null
          user_id: string
          vat_amount_ils: number | null
          wallet_bonus_ils: number
          wallet_bonus_percent: number
          wallet_credit_rate: number | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_ils?: number
          auto_topup?: boolean
          base_amount_ils?: number | null
          benefits: string
          card_mandate?: boolean
          created_at?: string
          customer_phone?: string | null
          duration_days: number
          environment: string
          id?: string
          invoice_number?: string | null
          invoice_url?: string | null
          mandate_at?: string | null
          paid_at?: string | null
          parent_order_id?: string | null
          payment_method?: string | null
          payment_url?: string | null
          personal_account_id?: string | null
          plan_code?: string | null
          provider_subscription_id?: string | null
          purpose?: string
          status?: string
          terms_accepted_at?: string | null
          title: string
          transaction_id?: string | null
          user_id: string
          vat_amount_ils?: number | null
          wallet_bonus_ils?: number
          wallet_bonus_percent?: number
          wallet_credit_rate?: number | null
          workspace_owner_id?: string | null
        }
        Update: {
          amount_ils?: number
          auto_topup?: boolean
          base_amount_ils?: number | null
          benefits?: string
          card_mandate?: boolean
          created_at?: string
          customer_phone?: string | null
          duration_days?: number
          environment?: string
          id?: string
          invoice_number?: string | null
          invoice_url?: string | null
          mandate_at?: string | null
          paid_at?: string | null
          parent_order_id?: string | null
          payment_method?: string | null
          payment_url?: string | null
          personal_account_id?: string | null
          plan_code?: string | null
          provider_subscription_id?: string | null
          purpose?: string
          status?: string
          terms_accepted_at?: string | null
          title?: string
          transaction_id?: string | null
          user_id?: string
          vat_amount_ils?: number | null
          wallet_bonus_ils?: number
          wallet_bonus_percent?: number
          wallet_credit_rate?: number | null
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grow_payment_orders_parent_order_id_fkey"
            columns: ["parent_order_id"]
            isOneToOne: false
            referencedRelation: "grow_payment_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grow_payment_orders_personal_account_id_fkey"
            columns: ["personal_account_id"]
            isOneToOne: false
            referencedRelation: "personal_whatsapp_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      grow_payment_settings: {
        Row: {
          benefits: string
          business_id: string
          duration_days: number | null
          enabled: boolean
          environment: string
          id: boolean
          make_webhook_url_live: string | null
          make_webhook_url_sandbox: string | null
          sending_mode: string
          subscription_title: string
          updated_at: string
          updated_by: string | null
          verification_phone: string
        }
        ComputedFields: never
        Insert: {
          benefits?: string
          business_id?: string
          duration_days?: number | null
          enabled?: boolean
          environment?: string
          id?: boolean
          make_webhook_url_live?: string | null
          make_webhook_url_sandbox?: string | null
          sending_mode?: string
          subscription_title?: string
          updated_at?: string
          updated_by?: string | null
          verification_phone?: string
        }
        Update: {
          benefits?: string
          business_id?: string
          duration_days?: number | null
          enabled?: boolean
          environment?: string
          id?: boolean
          make_webhook_url_live?: string | null
          make_webhook_url_sandbox?: string | null
          sending_mode?: string
          subscription_title?: string
          updated_at?: string
          updated_by?: string | null
          verification_phone?: string
        }
        Relationships: []
      }
      grow_saved_cards: {
        Row: {
          brand: string
          consent_at: string
          created_at: string
          last4: string
          order_id: string
          revoked_at: string | null
          vault_reference: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          brand: string
          consent_at: string
          created_at?: string
          last4: string
          order_id: string
          revoked_at?: string | null
          vault_reference: string
          workspace_owner_id: string
        }
        Update: {
          brand?: string
          consent_at?: string
          created_at?: string
          last4?: string
          order_id?: string
          revoked_at?: string | null
          vault_reference?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grow_saved_cards_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "grow_payment_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grow_saved_cards_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grow_subscription_entitlements: {
        Row: {
          auto_renew: boolean
          benefits: string
          cancelled_at: string | null
          expires_at: string
          order_id: string
          personal_account_id: string | null
          plan_code: string | null
          starts_at: string
          title: string
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_renew?: boolean
          benefits: string
          cancelled_at?: string | null
          expires_at: string
          order_id: string
          personal_account_id?: string | null
          plan_code?: string | null
          starts_at: string
          title: string
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          auto_renew?: boolean
          benefits?: string
          cancelled_at?: string | null
          expires_at?: string
          order_id?: string
          personal_account_id?: string | null
          plan_code?: string | null
          starts_at?: string
          title?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grow_subscription_entitlements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "grow_payment_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grow_subscription_entitlements_personal_account_id_fkey"
            columns: ["personal_account_id"]
            isOneToOne: false
            referencedRelation: "personal_whatsapp_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      holiday_greetings: {
        Row: {
          created_at: string
          greeting_date: string
          holiday_name: string
          id: string
          is_active: boolean
          message_template: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          greeting_date: string
          holiday_name: string
          id?: string
          is_active?: boolean
          message_template: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          greeting_date?: string
          holiday_name?: string
          id?: string
          is_active?: boolean
          message_template?: string
          updated_at?: string
        }
        Relationships: []
      }
      homely_broker_credentials: {
        Row: {
          connection_status: string
          created_at: string
          disabled_by: string | null
          disabled_reason: string | null
          homely_agency: string | null
          homely_feed_url: string | null
          homely_password_encrypted: string | null
          homely_username: string | null
          last_error: string | null
          last_verified_at: string | null
          updated_at: string
          user_id: string
          webhook_token: string
        }
        ComputedFields: never
        Insert: {
          connection_status?: string
          created_at?: string
          disabled_by?: string | null
          disabled_reason?: string | null
          homely_agency?: string | null
          homely_feed_url?: string | null
          homely_password_encrypted?: string | null
          homely_username?: string | null
          last_error?: string | null
          last_verified_at?: string | null
          updated_at?: string
          user_id: string
          webhook_token?: string
        }
        Update: {
          connection_status?: string
          created_at?: string
          disabled_by?: string | null
          disabled_reason?: string | null
          homely_agency?: string | null
          homely_feed_url?: string | null
          homely_password_encrypted?: string | null
          homely_username?: string | null
          last_error?: string | null
          last_verified_at?: string | null
          updated_at?: string
          user_id?: string
          webhook_token?: string
        }
        Relationships: []
      }
      homely_inbound_events: {
        Row: {
          created_at: string
          event_type: string | null
          id: string
          payload: NonNullable<Json>
          processed: boolean
          processing_note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type?: string | null
          id?: string
          payload?: NonNullable<Json>
          processed?: boolean
          processing_note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string | null
          id?: string
          payload?: NonNullable<Json>
          processed?: boolean
          processing_note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      homely_push_log: {
        Row: {
          category: string | null
          created_at: string
          error: string | null
          http_status: number | null
          id: string
          lead_id: string | null
          request: Json | null
          response: Json | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          error?: string | null
          http_status?: number | null
          id?: string
          lead_id?: string | null
          request?: Json | null
          response?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          error?: string | null
          http_status?: number | null
          id?: string
          lead_id?: string | null
          request?: Json | null
          response?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homely_push_log_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      import_balance_alerts: {
        Row: {
          job_id: string | null
          last_attempt_at: string
          notification_id: string | null
          recipient_id: string
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          job_id?: string | null
          last_attempt_at?: string
          notification_id?: string | null
          recipient_id: string
          result?: Json | null
        }
        Update: {
          job_id?: string | null
          last_attempt_at?: string
          notification_id?: string | null
          recipient_id?: string
          result?: Json | null
        }
        Relationships: []
      }
      import_history_deleted_records: {
        Row: {
          deleted_at: string
          deleted_by: string
          record_key: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          deleted_by: string
          record_key: string
        }
        Update: {
          deleted_at?: string
          deleted_by?: string
          record_key?: string
        }
        Relationships: []
      }
      import_invitation_followups: {
        Row: {
          channel: string
          created_at: string
          due_at: string
          last_error: string | null
          message: string
          provider_message_id: string | null
          queued_at: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          due_at: string
          last_error?: string | null
          message: string
          provider_message_id?: string | null
          queued_at?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          due_at?: string
          last_error?: string | null
          message?: string
          provider_message_id?: string | null
          queued_at?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_invitation_followups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inbound_emails_log: {
        Row: {
          body_text: string | null
          created_at: string
          from_email: string
          id: string
          matched_broker_user_id: string | null
          matched_lead_id: string | null
          provider: string
          provider_message_id: string | null
          raw_payload: Json | null
          status: string
          subject: string | null
          to_email: string | null
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          created_at?: string
          from_email: string
          id?: string
          matched_broker_user_id?: string | null
          matched_lead_id?: string | null
          provider?: string
          provider_message_id?: string | null
          raw_payload?: Json | null
          status?: string
          subject?: string | null
          to_email?: string | null
        }
        Update: {
          body_text?: string | null
          created_at?: string
          from_email?: string
          id?: string
          matched_broker_user_id?: string | null
          matched_lead_id?: string | null
          provider?: string
          provider_message_id?: string | null
          raw_payload?: Json | null
          status?: string
          subject?: string | null
          to_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inbound_emails_log_matched_lead_id_fkey"
            columns: ["matched_lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_favorites: {
        Row: {
          created_at: string
          target_id: string
          target_kind: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          target_id: string
          target_kind: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          target_id?: string
          target_kind?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      inquiry_guard_challenges: {
        Row: {
          attempts: number
          cities: string[]
          cleared_until: string | null
          created_at: string
          device_id: string | null
          id: string
          ip_hash: string | null
          otp_attempts: number
          otp_expires_at: string | null
          otp_hash: string | null
          otp_sent_count: number
          otp_verified_at: string | null
          phone: string | null
          reason: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          cities?: string[]
          cleared_until?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          otp_attempts?: number
          otp_expires_at?: string | null
          otp_hash?: string | null
          otp_sent_count?: number
          otp_verified_at?: string | null
          phone?: string | null
          reason?: string
          status?: string
        }
        Update: {
          attempts?: number
          cities?: string[]
          cleared_until?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          otp_attempts?: number
          otp_expires_at?: string | null
          otp_hash?: string | null
          otp_sent_count?: number
          otp_verified_at?: string | null
          phone?: string | null
          reason?: string
          status?: string
        }
        Relationships: []
      }
      inquiry_guard_events: {
        Row: {
          action: string
          city: string | null
          created_at: string
          device_id: string | null
          id: string
          ip_hash: string | null
          latitude: number | null
          listing_id: string | null
          longitude: number | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          city?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          latitude?: number | null
          listing_id?: string | null
          longitude?: number | null
          phone?: string | null
        }
        Update: {
          action?: string
          city?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          ip_hash?: string | null
          latitude?: number | null
          listing_id?: string | null
          longitude?: number | null
          phone?: string | null
        }
        Relationships: []
      }
      integration_alert_state: {
        Row: {
          integration: string
          is_alerting: boolean
          last_alerted_at: string | null
          last_recovered_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          integration: string
          is_alerting?: boolean
          last_alerted_at?: string | null
          last_recovered_at?: string | null
          updated_at?: string
        }
        Update: {
          integration?: string
          is_alerting?: boolean
          last_alerted_at?: string | null
          last_recovered_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      integration_error_logs: {
        Row: {
          context: Json | null
          created_at: string
          error_code: string | null
          error_message: string | null
          function_name: string | null
          id: string
          integration: string
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          function_name?: string | null
          id?: string
          integration: string
        }
        Update: {
          context?: Json | null
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          function_name?: string | null
          id?: string
          integration?: string
        }
        Relationships: []
      }
      interaction_activity_log: {
        Row: {
          action_type: string
          actor_id: string | null
          actor_label: string | null
          actor_type: string
          approval_queue_id: string | null
          confidence_score: number | null
          content: string
          created_at: string
          id: string
          live_post_url: string | null
          metadata: NonNullable<Json>
          parent_id: string | null
          platform: string
          sentiment: string | null
          source_citations: NonNullable<Json>
          thread_key: string
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          actor_id?: string | null
          actor_label?: string | null
          actor_type?: string
          approval_queue_id?: string | null
          confidence_score?: number | null
          content: string
          created_at?: string
          id?: string
          live_post_url?: string | null
          metadata?: NonNullable<Json>
          parent_id?: string | null
          platform?: string
          sentiment?: string | null
          source_citations?: NonNullable<Json>
          thread_key: string
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          action_type?: string
          actor_id?: string | null
          actor_label?: string | null
          actor_type?: string
          approval_queue_id?: string | null
          confidence_score?: number | null
          content?: string
          created_at?: string
          id?: string
          live_post_url?: string | null
          metadata?: NonNullable<Json>
          parent_id?: string | null
          platform?: string
          sentiment?: string | null
          source_citations?: NonNullable<Json>
          thread_key?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interaction_activity_log_approval_queue_id_fkey"
            columns: ["approval_queue_id"]
            isOneToOne: false
            referencedRelation: "approval_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_attachments: {
        Row: {
          created_at: string
          created_by: string
          file_name: string
          id: string
          last_sent_at: string | null
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          summary_role: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          file_name: string
          id?: string
          last_sent_at?: string | null
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          summary_role?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          last_sent_at?: string | null
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          summary_role?: string | null
        }
        Relationships: []
      }
      invite_bonus_settings: {
        Row: {
          friend_credits: number
          id: boolean
          referrer_credits: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          friend_credits?: number
          id?: boolean
          referrer_credits?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          friend_credits?: number
          id?: boolean
          referrer_credits?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      invite_dual_rewards: {
        Row: {
          created_at: string
          deal_id: string | null
          friend_amount: number
          id: string
          referral_id: string
          referred_user_id: string
          referrer_amount: number
          referrer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id?: string | null
          friend_amount: number
          id?: string
          referral_id: string
          referred_user_id: string
          referrer_amount: number
          referrer_id: string
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          friend_amount?: number
          id?: string
          referral_id?: string
          referred_user_id?: string
          referrer_amount?: number
          referrer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_dual_rewards_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "invite_verified_deals"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_simulation_runs: {
        Row: {
          armed_at: string
          last_error: string | null
          logged_in_at: string | null
          updated_at: string
          user_id: string
          voice_message_id: string | null
          voice_status: string
        }
        ComputedFields: never
        Insert: {
          armed_at?: string
          last_error?: string | null
          logged_in_at?: string | null
          updated_at?: string
          user_id: string
          voice_message_id?: string | null
          voice_status?: string
        }
        Update: {
          armed_at?: string
          last_error?: string | null
          logged_in_at?: string | null
          updated_at?: string
          user_id?: string
          voice_message_id?: string | null
          voice_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_simulation_runs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_verified_deals: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          source_id: string
          source_type: string
          status: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          source_id: string
          source_type: string
          status?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          source_id?: string
          source_type?: string
          status?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      kb_whitelist: {
        Row: {
          created_at: string
          id: string
          label: string | null
          phone_number: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          phone_number: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          phone_number?: string
          user_id?: string
        }
        Relationships: []
      }
      knowledge_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string
          document_id: string
          embedding: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          created_at?: string
          document_id: string
          embedding?: string | null
          id?: string
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          chunk_count: number
          created_at: string
          file_path: string | null
          id: string
          is_active: boolean
          raw_text: string | null
          source_metadata: Json | null
          source_type: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chunk_count?: number
          created_at?: string
          file_path?: string | null
          id?: string
          is_active?: boolean
          raw_text?: string | null
          source_metadata?: Json | null
          source_type?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          chunk_count?: number
          created_at?: string
          file_path?: string | null
          id?: string
          is_active?: boolean
          raw_text?: string | null
          source_metadata?: Json | null
          source_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      launch_promo_counter: {
        Row: {
          claimed_count: number
          id: number
          max_slots: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_count?: number
          id?: number
          max_slots?: number
          updated_at?: string
        }
        Update: {
          claimed_count?: number
          id?: number
          max_slots?: number
          updated_at?: string
        }
        Relationships: []
      }
      lead_closing_splits: {
        Row: {
          affiliate_id: string
          commission_amount: number
          computed_at: string
          lead_id: string | null
          paid_amount: number
          paid_at: string | null
          partner_amount: number
          partner_is_licensed: boolean
          partner_pct: number
          platform_amount: number
          retained_under: string | null
          submission_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          commission_amount?: number
          computed_at?: string
          lead_id?: string | null
          paid_amount?: number
          paid_at?: string | null
          partner_amount?: number
          partner_is_licensed: boolean
          partner_pct: number
          platform_amount?: number
          retained_under?: string | null
          submission_id: string
          workspace_owner_id: string
        }
        Update: {
          affiliate_id?: string
          commission_amount?: number
          computed_at?: string
          lead_id?: string | null
          paid_amount?: number
          paid_at?: string | null
          partner_amount?: number
          partner_is_licensed?: boolean
          partner_pct?: number
          platform_amount?: number
          retained_under?: string | null
          submission_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_closing_splits_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "affiliate_lead_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_daily_scans: {
        Row: {
          created_at: string
          created_by: string | null
          enabled: boolean
          kind: string
          last_charged_day: string | null
          last_run_at: string | null
          lead_id: string
          paused_reason: string | null
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          kind: string
          last_charged_day?: string | null
          last_run_at?: string | null
          lead_id: string
          paused_reason?: string | null
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          kind?: string
          last_charged_day?: string | null
          last_run_at?: string | null
          lead_id?: string
          paused_reason?: string | null
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_daily_scans_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_disputes: {
        Row: {
          affiliate_id: string | null
          appeal_deadline: string | null
          appeal_decided_at: string | null
          appeal_decided_by: string | null
          appeal_decision: string | null
          appeal_note: string | null
          appeal_reason: string | null
          appealed_at: string | null
          appealed_by: string | null
          charge_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          decision_due: string
          decision_note: string | null
          details: string | null
          id: string
          initial_check_due: string
          lead_id: string | null
          listing_id: string
          opened_by: string
          reason: string
          refunded_amount: number
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
          apply_dispute_refund: number | null
        }
        ComputedFields: "apply_dispute_refund"
        Insert: {
          affiliate_id?: string | null
          appeal_deadline?: string | null
          appeal_decided_at?: string | null
          appeal_decided_by?: string | null
          appeal_decision?: string | null
          appeal_note?: string | null
          appeal_reason?: string | null
          appealed_at?: string | null
          appealed_by?: string | null
          charge_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_due: string
          decision_note?: string | null
          details?: string | null
          id?: string
          initial_check_due: string
          lead_id?: string | null
          listing_id: string
          opened_by: string
          reason: string
          refunded_amount?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          affiliate_id?: string | null
          appeal_deadline?: string | null
          appeal_decided_at?: string | null
          appeal_decided_by?: string | null
          appeal_decision?: string | null
          appeal_note?: string | null
          appeal_reason?: string | null
          appealed_at?: string | null
          appealed_by?: string | null
          charge_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_due?: string
          decision_note?: string | null
          details?: string | null
          id?: string
          initial_check_due?: string
          lead_id?: string | null
          listing_id?: string
          opened_by?: string
          reason?: string
          refunded_amount?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      lead_field_enrichments: {
        Row: {
          created_at: string
          evidence: string
          field_key: string
          field_value: NonNullable<Json>
          id: string
          lead_id: string
          source_at: string | null
          source_channel: string | null
          source_id: string | null
          source_label: string
          source_type: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence: string
          field_key: string
          field_value: NonNullable<Json>
          id?: string
          lead_id: string
          source_at?: string | null
          source_channel?: string | null
          source_id?: string | null
          source_label: string
          source_type: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          evidence?: string
          field_key?: string
          field_value?: NonNullable<Json>
          id?: string
          lead_id?: string
          source_at?: string | null
          source_channel?: string | null
          source_id?: string | null
          source_label?: string
          source_type?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_field_enrichments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_first_whatsapp_claims: {
        Row: {
          created_at: string
          lead_id: string
          message_id: string | null
          phone_number: string
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lead_id: string
          message_id?: string | null
          phone_number: string
          status?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          lead_id?: string
          message_id?: string | null
          phone_number?: string
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_first_whatsapp_claims_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_listings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          lead_id: string
          listing_id: string
          relation: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id: string
          listing_id: string
          relation?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          lead_id?: string
          listing_id?: string
          relation?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_listings_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_listings_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_match_memory: {
        Row: {
          created_at: string
          direction: string
          draft_id: string | null
          lead_id: string
          neighborhood: string | null
          price: number | null
          property_key: string
          property_url: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction?: string
          draft_id?: string | null
          lead_id: string
          neighborhood?: string | null
          price?: number | null
          property_key: string
          property_url?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          direction?: string
          draft_id?: string | null
          lead_id?: string
          neighborhood?: string | null
          price?: number | null
          property_key?: string
          property_url?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_match_memory_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_property_sends: {
        Row: {
          created_at: string
          created_by: string | null
          external_id: string | null
          fingerprint: string | null
          id: string
          lead_id: string
          listing_id: string | null
          responded_at: string | null
          response: string
          response_note: string | null
          sent_at: string
          snapshot: NonNullable<Json>
          source: string
          url: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          external_id?: string | null
          fingerprint?: string | null
          id?: string
          lead_id: string
          listing_id?: string | null
          responded_at?: string | null
          response?: string
          response_note?: string | null
          sent_at?: string
          snapshot?: NonNullable<Json>
          source?: string
          url?: string | null
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          external_id?: string | null
          fingerprint?: string | null
          id?: string
          lead_id?: string
          listing_id?: string | null
          responded_at?: string | null
          response?: string
          response_note?: string | null
          sent_at?: string
          snapshot?: NonNullable<Json>
          source?: string
          url?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_property_sends_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_type_clicks: {
        Row: {
          created_at: string
          id: string
          lead_type: string
          listing_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lead_type: string
          listing_id: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_type?: string
          listing_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      lead_whatsapp_scans: {
        Row: {
          completed_at: string | null
          created_at: string
          error: string | null
          id: string
          imported_count: number
          lead_id: string
          message_count: number
          range_days: number | null
          range_end: string
          range_start: string | null
          request_key: string
          requested_by: string
          status: string
          summary: string
          tasks: NonNullable<Json>
          tip: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          imported_count?: number
          lead_id: string
          message_count?: number
          range_days?: number | null
          range_end: string
          range_start?: string | null
          request_key?: string
          requested_by: string
          status?: string
          summary?: string
          tasks?: NonNullable<Json>
          tip?: string
          workspace_owner_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          imported_count?: number
          lead_id?: string
          message_count?: number
          range_days?: number | null
          range_end?: string
          range_start?: string | null
          request_key?: string
          requested_by?: string
          status?: string
          summary?: string
          tasks?: NonNullable<Json>
          tip?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_whatsapp_scans_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          address: string | null
          agency_name: string | null
          ai_autopilot: boolean | null
          assigned_to: string | null
          birth_date: string | null
          city: string | null
          commission_amount: number | null
          commission_currency: string | null
          created_at: string | null
          created_by_bulk: boolean
          deal_type: string
          drip_last_sent_at: string | null
          drip_stage: number
          email: string | null
          engagement_score: number | null
          expected_close_date: string | null
          fts: unknown
          full_name: string | null
          gender: string | null
          id: string
          identity_number: string | null
          inbox_done_at: string | null
          instagram_handle: string | null
          instagram_psid: string | null
          interaction_outcome: string | null
          interest_score_json: Json | null
          interest_scores: Json | null
          interest_tag: string | null
          is_bookmarked: boolean
          is_demo: boolean
          is_voted: boolean | null
          last_interaction_at: string | null
          lead_category: string | null
          lead_stage: string
          lease_end_date: string | null
          lifecycle_stage: string
          linked_listing_id: string | null
          loss_reason: string | null
          loss_reason_note: string | null
          loyalty_tier: string | null
          messenger_id: string | null
          messenger_psid: string | null
          neighborhood: string | null
          notes: string | null
          operating_area: string | null
          outcome_set_at: string | null
          outcome_set_by: string | null
          phone_number: string
          preferences: NonNullable<Json>
          previous_priority_score: number
          priority_score: number
          priority_score_components: NonNullable<Json>
          priority_score_updated_at: string | null
          profile_picture_url: string | null
          received_at: string | null
          received_at_has_time: boolean
          rita_mode: string | null
          sentiment: string | null
          status: string | null
          telegram_username: string | null
          wa_opt_out: boolean
          workspace_owner_id: string | null
          lead_identity_keys: string[] | null
        }
        ComputedFields: "lead_identity_keys"
        Insert: {
          address?: string | null
          agency_name?: string | null
          ai_autopilot?: boolean | null
          assigned_to?: string | null
          birth_date?: string | null
          city?: string | null
          commission_amount?: number | null
          commission_currency?: string | null
          created_at?: string | null
          created_by_bulk?: boolean
          deal_type?: string
          drip_last_sent_at?: string | null
          drip_stage?: number
          email?: string | null
          engagement_score?: number | null
          expected_close_date?: string | null
          fts?: never
          full_name?: string | null
          gender?: string | null
          id?: string
          identity_number?: string | null
          inbox_done_at?: string | null
          instagram_handle?: string | null
          instagram_psid?: string | null
          interaction_outcome?: string | null
          interest_score_json?: Json | null
          interest_scores?: Json | null
          interest_tag?: string | null
          is_bookmarked?: boolean
          is_demo?: boolean
          is_voted?: boolean | null
          last_interaction_at?: string | null
          lead_category?: never
          lead_stage?: string
          lease_end_date?: string | null
          lifecycle_stage?: string
          linked_listing_id?: string | null
          loss_reason?: string | null
          loss_reason_note?: string | null
          loyalty_tier?: string | null
          messenger_id?: string | null
          messenger_psid?: string | null
          neighborhood?: string | null
          notes?: string | null
          operating_area?: string | null
          outcome_set_at?: string | null
          outcome_set_by?: string | null
          phone_number: string
          preferences?: NonNullable<Json>
          previous_priority_score?: number
          priority_score?: number
          priority_score_components?: NonNullable<Json>
          priority_score_updated_at?: string | null
          profile_picture_url?: string | null
          received_at?: string | null
          received_at_has_time?: boolean
          rita_mode?: string | null
          sentiment?: string | null
          status?: string | null
          telegram_username?: string | null
          wa_opt_out?: boolean
          workspace_owner_id?: string | null
        }
        Update: {
          address?: string | null
          agency_name?: string | null
          ai_autopilot?: boolean | null
          assigned_to?: string | null
          birth_date?: string | null
          city?: string | null
          commission_amount?: number | null
          commission_currency?: string | null
          created_at?: string | null
          created_by_bulk?: boolean
          deal_type?: string
          drip_last_sent_at?: string | null
          drip_stage?: number
          email?: string | null
          engagement_score?: number | null
          expected_close_date?: string | null
          fts?: never
          full_name?: string | null
          gender?: string | null
          id?: string
          identity_number?: string | null
          inbox_done_at?: string | null
          instagram_handle?: string | null
          instagram_psid?: string | null
          interaction_outcome?: string | null
          interest_score_json?: Json | null
          interest_scores?: Json | null
          interest_tag?: string | null
          is_bookmarked?: boolean
          is_demo?: boolean
          is_voted?: boolean | null
          last_interaction_at?: string | null
          lead_category?: never
          lead_stage?: string
          lease_end_date?: string | null
          lifecycle_stage?: string
          linked_listing_id?: string | null
          loss_reason?: string | null
          loss_reason_note?: string | null
          loyalty_tier?: string | null
          messenger_id?: string | null
          messenger_psid?: string | null
          neighborhood?: string | null
          notes?: string | null
          operating_area?: string | null
          outcome_set_at?: string | null
          outcome_set_by?: string | null
          phone_number?: string
          preferences?: NonNullable<Json>
          previous_priority_score?: number
          priority_score?: number
          priority_score_components?: NonNullable<Json>
          priority_score_updated_at?: string | null
          profile_picture_url?: string | null
          received_at?: string | null
          received_at_has_time?: boolean
          rita_mode?: string | null
          sentiment?: string | null
          status?: string | null
          telegram_username?: string | null
          wa_opt_out?: boolean
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_linked_listing_id_fkey"
            columns: ["linked_listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      learned_broker_genders: {
        Row: {
          gender: string
          learned_by: string
          name_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          gender: string
          learned_by: string
          name_key: string
          updated_at?: string
        }
        Update: {
          gender?: string
          learned_by?: string
          name_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learned_broker_genders_learned_by_fkey"
            columns: ["learned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      link_clicks: {
        Row: {
          clicked_at: string
          code: string | null
          id: string
          signed_in_at: string | null
          signed_in_user_id: string | null
          source: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          clicked_at?: string
          code?: string | null
          id?: string
          signed_in_at?: string | null
          signed_in_user_id?: string | null
          source?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          clicked_at?: string
          code?: string | null
          id?: string
          signed_in_at?: string | null
          signed_in_user_id?: string | null
          source?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "link_clicks_code_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "short_links"
            referencedColumns: ["code"]
          },
        ]
      }
      listing_campaigns: {
        Row: {
          batch: string
          channel: string
          created_at: string
          created_by: string
          id: string
          listing_id: string
          name: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          batch: string
          channel: string
          created_at?: string
          created_by?: string
          id?: string
          listing_id: string
          name?: string | null
          workspace_owner_id: string
        }
        Update: {
          batch?: string
          channel?: string
          created_at?: string
          created_by?: string
          id?: string
          listing_id?: string
          name?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      listing_favorites: {
        Row: {
          created_at: string
          id: string
          listing_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_favorites_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_inquiry_states: {
        Row: {
          answers: NonNullable<Json>
          channel: string
          created_at: string
          evidence_source: string | null
          lead_id: string
          listing_id: string
          questions: NonNullable<Json>
          updated_at: string
          verified_name: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          channel: string
          created_at?: string
          evidence_source?: string | null
          lead_id: string
          listing_id: string
          questions?: NonNullable<Json>
          updated_at?: string
          verified_name?: string | null
          workspace_owner_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          channel?: string
          created_at?: string
          evidence_source?: string | null
          lead_id?: string
          listing_id?: string
          questions?: NonNullable<Json>
          updated_at?: string
          verified_name?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_inquiry_states_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listing_inquiry_states_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_lead_charges: {
        Row: {
          affiliate_id: string | null
          created_at: string
          dispute_status: string | null
          extra_fee: number
          extra_fields_count: number
          gross: number
          id: string
          is_leftover: boolean
          lead_id: string | null
          listing_id: string
          purchase_price: number | null
          purchased_at: string | null
          tier: number
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id?: string | null
          created_at?: string
          dispute_status?: string | null
          extra_fee?: number
          extra_fields_count?: number
          gross?: number
          id?: string
          is_leftover?: boolean
          lead_id?: string | null
          listing_id: string
          purchase_price?: number | null
          purchased_at?: string | null
          tier: number
          workspace_owner_id: string
        }
        Update: {
          affiliate_id?: string | null
          created_at?: string
          dispute_status?: string | null
          extra_fee?: number
          extra_fields_count?: number
          gross?: number
          id?: string
          is_leftover?: boolean
          lead_id?: string | null
          listing_id?: string
          purchase_price?: number | null
          purchased_at?: string | null
          tier?: number
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_lead_charges_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_reward_snapshots: {
        Row: {
          affiliate_id: string
          asking_price: number | null
          created_at: string
          daily_lead_cap: number | null
          id: string
          listing_id: string
          referral_id: string | null
          terms: NonNullable<Json>
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier4_amount: number | null
          tier4_type: string | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          asking_price?: number | null
          created_at?: string
          daily_lead_cap?: number | null
          id?: string
          listing_id: string
          referral_id?: string | null
          terms?: NonNullable<Json>
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier4_amount?: number | null
          tier4_type?: string | null
          workspace_owner_id?: string | null
        }
        Update: {
          affiliate_id?: string
          asking_price?: number | null
          created_at?: string
          daily_lead_cap?: number | null
          id?: string
          listing_id?: string
          referral_id?: string | null
          terms?: NonNullable<Json>
          tier1_amount?: number
          tier2_amount?: number
          tier3_amount?: number
          tier4_amount?: number | null
          tier4_type?: string | null
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      listing_source_tombstones: {
        Row: {
          removed_at: string
          source_key: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          removed_at?: string
          source_key: string
          workspace_owner_id: string
        }
        Update: {
          removed_at?: string
          source_key?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      listing_stat_events: {
        Row: {
          affiliate_id: string | null
          amount: number
          created_at: string
          event_type: string
          id: string
          listing_id: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id?: string | null
          amount?: number
          created_at?: string
          event_type: string
          id?: string
          listing_id: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          affiliate_id?: string | null
          amount?: number
          created_at?: string
          event_type?: string
          id?: string
          listing_id?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_stat_events_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          additional_details: NonNullable<Json>
          address: string | null
          affiliate_approved_at: string | null
          affiliate_enabled: boolean
          affiliate_reward_amount: number
          affiliate_reward_type: string
          affiliate_tier1_amount: number
          affiliate_tier2_amount: number
          affiliate_tier3_amount: number
          affiliate_tier3_type: string
          affiliate_tier4_amount: number
          affiliate_tier4_type: string
          apartment_number: string | null
          area_perks: Json | null
          asking_price: number
          attributes: NonNullable<Json>
          availability_check_count: number
          availability_check_sent_at: string | null
          availability_confirmed_at: string | null
          available_from: string | null
          canonical_duplicate_of: string | null
          city: string | null
          contact_options: NonNullable<Json>
          created_at: string
          daily_lead_cap: number | null
          deal_type: string | null
          description: string
          developer_project_id: string | null
          developer_unit_key: string | null
          distribution_paused: boolean
          distribution_paused_at: string | null
          elevator: boolean | null
          embedding: string | null
          external_id: string | null
          extracted_from_lead_id: string | null
          extracted_from_message_id: string | null
          extraction_metadata: NonNullable<Json>
          featured_until: string | null
          features: NonNullable<Json>
          floor: number | null
          furniture_details: NonNullable<Json>
          house_number: string | null
          id: string
          image_url: string | null
          is_featured: boolean
          is_investment_opportunity: boolean
          is_promoted: boolean
          is_published: boolean
          last_activity_at: string
          latitude: number | null
          lifecycle_stage: string
          lifecycle_updated_at: string
          long_description: string | null
          longitude: number | null
          media_documents: NonNullable<Json>
          media_photos: Json | null
          neighborhood: string | null
          office_notes: string | null
          owner_id: string | null
          parking: boolean | null
          price_history: NonNullable<Json>
          project_name: string | null
          promoted_until: string | null
          property_title: string
          public_views: number
          rooms: number | null
          short_description: string | null
          slug: string
          source: string
          source_metadata: Json | null
          source_url: string | null
          sqm: number | null
          status: string
          updated_at: string
          user_id: string
          workspace_owner_id: string | null
          listing_embedding_text: string | null
        }
        ComputedFields: "listing_embedding_text"
        Insert: {
          additional_details?: NonNullable<Json>
          address?: string | null
          affiliate_approved_at?: string | null
          affiliate_enabled?: boolean
          affiliate_reward_amount?: number
          affiliate_reward_type?: string
          affiliate_tier1_amount?: number
          affiliate_tier2_amount?: number
          affiliate_tier3_amount?: number
          affiliate_tier3_type?: string
          affiliate_tier4_amount?: number
          affiliate_tier4_type?: string
          apartment_number?: string | null
          area_perks?: Json | null
          asking_price?: number
          attributes?: NonNullable<Json>
          availability_check_count?: number
          availability_check_sent_at?: string | null
          availability_confirmed_at?: string | null
          available_from?: string | null
          canonical_duplicate_of?: string | null
          city?: string | null
          contact_options?: NonNullable<Json>
          created_at?: string
          daily_lead_cap?: number | null
          deal_type?: string | null
          description: string
          developer_project_id?: string | null
          developer_unit_key?: string | null
          distribution_paused?: boolean
          distribution_paused_at?: string | null
          elevator?: boolean | null
          embedding?: string | null
          external_id?: string | null
          extracted_from_lead_id?: string | null
          extracted_from_message_id?: string | null
          extraction_metadata?: NonNullable<Json>
          featured_until?: string | null
          features?: NonNullable<Json>
          floor?: number | null
          furniture_details?: NonNullable<Json>
          house_number?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_investment_opportunity?: boolean
          is_promoted?: boolean
          is_published?: boolean
          last_activity_at?: string
          latitude?: number | null
          lifecycle_stage?: string
          lifecycle_updated_at?: string
          long_description?: string | null
          longitude?: number | null
          media_documents?: NonNullable<Json>
          media_photos?: Json | null
          neighborhood?: string | null
          office_notes?: string | null
          owner_id?: string | null
          parking?: boolean | null
          price_history?: NonNullable<Json>
          project_name?: string | null
          promoted_until?: string | null
          property_title: string
          public_views?: number
          rooms?: number | null
          short_description?: string | null
          slug: string
          source?: string
          source_metadata?: Json | null
          source_url?: string | null
          sqm?: number | null
          status?: string
          updated_at?: string
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          additional_details?: NonNullable<Json>
          address?: string | null
          affiliate_approved_at?: string | null
          affiliate_enabled?: boolean
          affiliate_reward_amount?: number
          affiliate_reward_type?: string
          affiliate_tier1_amount?: number
          affiliate_tier2_amount?: number
          affiliate_tier3_amount?: number
          affiliate_tier3_type?: string
          affiliate_tier4_amount?: number
          affiliate_tier4_type?: string
          apartment_number?: string | null
          area_perks?: Json | null
          asking_price?: number
          attributes?: NonNullable<Json>
          availability_check_count?: number
          availability_check_sent_at?: string | null
          availability_confirmed_at?: string | null
          available_from?: string | null
          canonical_duplicate_of?: string | null
          city?: string | null
          contact_options?: NonNullable<Json>
          created_at?: string
          daily_lead_cap?: number | null
          deal_type?: string | null
          description?: string
          developer_project_id?: string | null
          developer_unit_key?: string | null
          distribution_paused?: boolean
          distribution_paused_at?: string | null
          elevator?: boolean | null
          embedding?: string | null
          external_id?: string | null
          extracted_from_lead_id?: string | null
          extracted_from_message_id?: string | null
          extraction_metadata?: NonNullable<Json>
          featured_until?: string | null
          features?: NonNullable<Json>
          floor?: number | null
          furniture_details?: NonNullable<Json>
          house_number?: string | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_investment_opportunity?: boolean
          is_promoted?: boolean
          is_published?: boolean
          last_activity_at?: string
          latitude?: number | null
          lifecycle_stage?: string
          lifecycle_updated_at?: string
          long_description?: string | null
          longitude?: number | null
          media_documents?: NonNullable<Json>
          media_photos?: Json | null
          neighborhood?: string | null
          office_notes?: string | null
          owner_id?: string | null
          parking?: boolean | null
          price_history?: NonNullable<Json>
          project_name?: string | null
          promoted_until?: string | null
          property_title?: string
          public_views?: number
          rooms?: number | null
          short_description?: string | null
          slug?: string
          source?: string
          source_metadata?: Json | null
          source_url?: string | null
          sqm?: number | null
          status?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "listings_developer_project_id_fkey"
            columns: ["developer_project_id"]
            isOneToOne: false
            referencedRelation: "developer_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listings: {
        Row: {
          address: string | null
          apartment_number: string | null
          attributes: NonNullable<Json>
          city: string | null
          created_at: string
          deal_type: string
          description: string | null
          external_id: string | null
          first_seen_at: string
          floor: number | null
          house_number: string | null
          id: string
          last_seen_at: string
          neighborhood: string | null
          photos: NonNullable<Json>
          price: number | null
          property_type: string | null
          published_at: string | null
          raw: NonNullable<Json>
          rooms: number | null
          source: string
          source_url: string
          sqm: number | null
          title: string | null
          updated_at: string
          updated_at_source: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          apartment_number?: string | null
          attributes?: NonNullable<Json>
          city?: string | null
          created_at?: string
          deal_type?: string
          description?: string | null
          external_id?: string | null
          first_seen_at?: string
          floor?: number | null
          house_number?: string | null
          id?: string
          last_seen_at?: string
          neighborhood?: string | null
          photos?: NonNullable<Json>
          price?: number | null
          property_type?: string | null
          published_at?: string | null
          raw?: NonNullable<Json>
          rooms?: number | null
          source?: string
          source_url: string
          sqm?: number | null
          title?: string | null
          updated_at?: string
          updated_at_source?: string | null
        }
        Update: {
          address?: string | null
          apartment_number?: string | null
          attributes?: NonNullable<Json>
          city?: string | null
          created_at?: string
          deal_type?: string
          description?: string | null
          external_id?: string | null
          first_seen_at?: string
          floor?: number | null
          house_number?: string | null
          id?: string
          last_seen_at?: string
          neighborhood?: string | null
          photos?: NonNullable<Json>
          price?: number | null
          property_type?: string | null
          published_at?: string | null
          raw?: NonNullable<Json>
          rooms?: number | null
          source?: string
          source_url?: string
          sqm?: number | null
          title?: string | null
          updated_at?: string
          updated_at_source?: string | null
        }
        Relationships: []
      }
      market_pulse_cache: {
        Row: {
          cache_key: string
          expires_at: string
          fetched_at: string
          id: string
          payload: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          expires_at: string
          fetched_at?: string
          id?: string
          payload: NonNullable<Json>
          source: string
        }
        Update: {
          cache_key?: string
          expires_at?: string
          fetched_at?: string
          id?: string
          payload?: NonNullable<Json>
          source?: string
        }
        Relationships: []
      }
      market_research_logs: {
        Row: {
          address: string
          agent_summary: string | null
          created_at: string | null
          created_by: string | null
          id: string
          metadata: Json | null
          property_evaluation_data: Json | null
        }
        ComputedFields: never
        Insert: {
          address: string
          agent_summary?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          metadata?: Json | null
          property_evaluation_data?: Json | null
        }
        Update: {
          address?: string
          agent_summary?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          metadata?: Json | null
          property_evaluation_data?: Json | null
        }
        Relationships: []
      }
      market_scrape_runs: {
        Row: {
          claimed_at: string
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          new_count: number
          run_date: string
          scraped_count: number
          shared_count: number
          slot: string
          source: string
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          new_count?: number
          run_date: string
          scraped_count?: number
          shared_count?: number
          slot: string
          source?: string
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          claimed_at?: string
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          new_count?: number
          run_date?: string
          scraped_count?: number
          shared_count?: number
          slot?: string
          source?: string
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      market_scrape_state: {
        Row: {
          city: string
          created_at: string
          deal_type: string
          id: string
          last_new_count: number
          last_run_at: string | null
          last_success_at: string | null
          source: string
          updated_at: string
          watermark_published_at: string | null
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          deal_type: string
          id?: string
          last_new_count?: number
          last_run_at?: string | null
          last_success_at?: string | null
          source?: string
          updated_at?: string
          watermark_published_at?: string | null
        }
        Update: {
          city?: string
          created_at?: string
          deal_type?: string
          id?: string
          last_new_count?: number
          last_run_at?: string | null
          last_success_at?: string | null
          source?: string
          updated_at?: string
          watermark_published_at?: string | null
        }
        Relationships: []
      }
      marketing_companies: {
        Row: {
          contact_gender: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          created_by: string | null
          id: string
          is_demo: boolean
          name: string
          owner_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          contact_gender?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name: string
          owner_user_id?: string | null
        }
        Update: {
          contact_gender?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          owner_user_id?: string | null
        }
        Relationships: []
      }
      media_library: {
        Row: {
          created_at: string
          file_name: string
          id: string
          media_kind: string
          mime_type: string | null
          public_url: string
          size_bytes: number | null
          source: string | null
          source_metadata: Json | null
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          media_kind: string
          mime_type?: string | null
          public_url: string
          size_bytes?: number | null
          source?: string | null
          source_metadata?: Json | null
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          media_kind?: string
          mime_type?: string | null
          public_url?: string
          size_bytes?: number | null
          source?: string | null
          source_metadata?: Json | null
          storage_path?: string
          user_id?: string
        }
        Relationships: []
      }
      media_vision_cache: {
        Row: {
          cache_key: string
          created_at: string
          model: string
          verdict: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          model: string
          verdict: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string
          model?: string
          verdict?: NonNullable<Json>
        }
        Relationships: []
      }
      meetings: {
        Row: {
          call_reminder_claimed_at: string | null
          call_reminder_error: string | null
          call_reminder_status: string | null
          conference_link: string | null
          created_at: string
          description: string | null
          ends_at: string
          google_calendar_event_id: string | null
          id: string
          lead_email: string | null
          lead_id: string | null
          lead_name: string | null
          lead_phone: string | null
          location: string | null
          metadata: NonNullable<Json>
          reminder_1h_sent_at: string | null
          starts_at: string
          status: string
          timezone: string
          title: string
          updated_at: string
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          call_reminder_claimed_at?: string | null
          call_reminder_error?: string | null
          call_reminder_status?: string | null
          conference_link?: string | null
          created_at?: string
          description?: string | null
          ends_at: string
          google_calendar_event_id?: string | null
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name?: string | null
          lead_phone?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          reminder_1h_sent_at?: string | null
          starts_at: string
          status?: string
          timezone?: string
          title: string
          updated_at?: string
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          call_reminder_claimed_at?: string | null
          call_reminder_error?: string | null
          call_reminder_status?: string | null
          conference_link?: string | null
          created_at?: string
          description?: string | null
          ends_at?: string
          google_calendar_event_id?: string | null
          id?: string
          lead_email?: string | null
          lead_id?: string | null
          lead_name?: string | null
          lead_phone?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          reminder_1h_sent_at?: string | null
          starts_at?: string
          status?: string
          timezone?: string
          title?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      messages: {
        Row: {
          ai_assisted: boolean
          channel: string | null
          content: string | null
          created_at: string | null
          direction: string | null
          disclosure_appended: boolean
          id: string
          lead_id: string | null
          metadata: Json | null
          platform: string | null
          sender_type: string | null
          template_key: string | null
          template_label: string | null
        }
        ComputedFields: never
        Insert: {
          ai_assisted?: boolean
          channel?: string | null
          content?: string | null
          created_at?: string | null
          direction?: string | null
          disclosure_appended?: boolean
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          platform?: string | null
          sender_type?: string | null
          template_key?: string | null
          template_label?: string | null
        }
        Update: {
          ai_assisted?: boolean
          channel?: string | null
          content?: string | null
          created_at?: string | null
          direction?: string | null
          disclosure_appended?: boolean
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          platform?: string | null
          sender_type?: string | null
          template_key?: string | null
          template_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      messenger_page_bindings: {
        Row: {
          created_at: string
          id: string
          is_platform_shared: boolean
          is_selected: boolean
          owner_id: string
          page_access_token: string
          page_avatar_url: string | null
          page_id: string
          page_name: string | null
          sync_strategy: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_platform_shared?: boolean
          is_selected?: boolean
          owner_id: string
          page_access_token: string
          page_avatar_url?: string | null
          page_id: string
          page_name?: string | null
          sync_strategy?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_platform_shared?: boolean
          is_selected?: boolean
          owner_id?: string
          page_access_token?: string
          page_avatar_url?: string | null
          page_id?: string
          page_name?: string | null
          sync_strategy?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_ad_campaigns: {
        Row: {
          audience_type: string
          created_at: string
          creative_variants: NonNullable<Json>
          daily_budget: number
          id: string
          meta_campaign_id: string | null
          metrics: NonNullable<Json>
          name: string
          objective: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience_type?: string
          created_at?: string
          creative_variants?: NonNullable<Json>
          daily_budget?: number
          id?: string
          meta_campaign_id?: string | null
          metrics?: NonNullable<Json>
          name: string
          objective?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audience_type?: string
          created_at?: string
          creative_variants?: NonNullable<Json>
          daily_budget?: number
          id?: string
          meta_campaign_id?: string | null
          metrics?: NonNullable<Json>
          name?: string
          objective?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      monitoring_activity_controls: {
        Row: {
          changed_at: string
          changed_by: string | null
          paused: boolean
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          paused?: boolean
          workspace_owner_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          paused?: boolean
          workspace_owner_id?: string
        }
        Relationships: []
      }
      monthly_free_credit_grants: {
        Row: {
          amount_ils: number
          created_at: string
          credits: number
          grant_month: string
          id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ils?: number
          created_at?: string
          credits?: number
          grant_month: string
          id?: string
          workspace_owner_id: string
        }
        Update: {
          amount_ils?: number
          created_at?: string
          credits?: number
          grant_month?: string
          id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          created_at: string
          delivery_channel: string
          event_channels: NonNullable<Json>
          id: string
          notify_critical_question: boolean
          notify_meeting_booked: boolean
          notify_new_high_priority: boolean
          panel_preferences: NonNullable<Json>
          quiet_hours_end: string | null
          quiet_hours_start: string | null
          quiet_hours_weekly: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_channel?: string
          event_channels?: NonNullable<Json>
          id?: string
          notify_critical_question?: boolean
          notify_meeting_booked?: boolean
          notify_new_high_priority?: boolean
          panel_preferences?: NonNullable<Json>
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          quiet_hours_weekly?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          delivery_channel?: string
          event_channels?: NonNullable<Json>
          id?: string
          notify_critical_question?: boolean
          notify_meeting_booked?: boolean
          notify_new_high_priority?: boolean
          panel_preferences?: NonNullable<Json>
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          quiet_hours_weekly?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_states: {
        Row: {
          created_at: string
          id: string
          is_deleted: boolean
          is_read: boolean
          notif_key: string
          updated_at: string
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          is_read?: boolean
          notif_key: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          is_read?: boolean
          notif_key?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          channel: string
          created_at: string
          deep_link: string
          delivered: boolean
          delivery_result: NonNullable<Json>
          event_type: string
          id: string
          lead_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          created_at?: string
          deep_link: string
          delivered?: boolean
          delivery_result?: NonNullable<Json>
          event_type: string
          id?: string
          lead_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          deep_link?: string
          delivered?: boolean
          delivery_result?: NonNullable<Json>
          event_type?: string
          id?: string
          lead_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      oauth_connection_states: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          provider: string
          return_origin: string | null
          state: string
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          provider: string
          return_origin?: string | null
          state: string
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          provider?: string
          return_origin?: string | null
          state?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      official_brokers_registry: {
        Row: {
          checked_at: string
          display_name: string | null
          holder_name: string
          license_number: string
          registry_city: string | null
          source_updated_at: string
          source_url: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          display_name?: string | null
          holder_name: string
          license_number: string
          registry_city?: string | null
          source_updated_at: string
          source_url: string
        }
        Update: {
          checked_at?: string
          display_name?: string | null
          holder_name?: string
          license_number?: string
          registry_city?: string | null
          source_updated_at?: string
          source_url?: string
        }
        Relationships: []
      }
      onboarding_progress: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          is_complete: boolean
          metadata: NonNullable<Json>
          status: string
          step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_complete?: boolean
          metadata?: NonNullable<Json>
          status?: string
          step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_complete?: boolean
          metadata?: NonNullable<Json>
          status?: string
          step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onboarding_state: {
        Row: {
          cold_conversion_rate: number
          cold_list_count: number | null
          completed_at: string | null
          created_at: string
          hot_conversion_rate: number
          hot_list_count: number | null
          id: string
          initial_message: string | null
          step: number
          tone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cold_conversion_rate?: number
          cold_list_count?: number | null
          completed_at?: string | null
          created_at?: string
          hot_conversion_rate?: number
          hot_list_count?: number | null
          id?: string
          initial_message?: string | null
          step?: number
          tone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cold_conversion_rate?: number
          cold_list_count?: number | null
          completed_at?: string | null
          created_at?: string
          hot_conversion_rate?: number
          hot_list_count?: number | null
          id?: string
          initial_message?: string | null
          step?: number
          tone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      outbound_emails_log: {
        Row: {
          body_text: string | null
          created_at: string
          error: string | null
          from_email: string
          id: string
          provider: string
          provider_message_id: string | null
          sent_by: string | null
          status: string
          subject: string | null
          to_email: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          created_at?: string
          error?: string | null
          from_email: string
          id?: string
          provider: string
          provider_message_id?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          to_email: string
          workspace_owner_id?: string | null
        }
        Update: {
          body_text?: string | null
          created_at?: string
          error?: string | null
          from_email?: string
          id?: string
          provider?: string
          provider_message_id?: string | null
          sent_by?: string | null
          status?: string
          subject?: string | null
          to_email?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      outreach_auto_policies: {
        Row: {
          auto_draft: boolean
          created_at: string
          id: string
          tier: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_draft?: boolean
          created_at?: string
          id?: string
          tier: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_draft?: boolean
          created_at?: string
          id?: string
          tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      outreach_suggestions: {
        Row: {
          ai_generated: boolean
          created_at: string
          dismissed_at: string | null
          draft_message: string
          id: string
          lead_id: string
          metadata: NonNullable<Json>
          status: string
          tier: string | null
          trigger_reason: string
          trigger_type: string
          updated_at: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_generated?: boolean
          created_at?: string
          dismissed_at?: string | null
          draft_message: string
          id?: string
          lead_id: string
          metadata?: NonNullable<Json>
          status?: string
          tier?: string | null
          trigger_reason: string
          trigger_type: string
          updated_at?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          ai_generated?: boolean
          created_at?: string
          dismissed_at?: string | null
          draft_message?: string
          id?: string
          lead_id?: string
          metadata?: NonNullable<Json>
          status?: string
          tier?: string | null
          trigger_reason?: string
          trigger_type?: string
          updated_at?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      partner_brokers: {
        Row: {
          agency: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          notes: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          is_active?: boolean
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agency?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_methods: {
        Row: {
          added_by: string | null
          auto_recharge_enabled: boolean
          brand: string | null
          created_at: string
          exp_month: number | null
          exp_year: number | null
          id: string
          is_default: boolean
          last_charge_at: string | null
          last_charge_error: string | null
          last4: string | null
          provider: string
          provider_token: string | null
          recharge_amount: number
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          auto_recharge_enabled?: boolean
          brand?: string | null
          created_at?: string
          exp_month?: number | null
          exp_year?: number | null
          id?: string
          is_default?: boolean
          last_charge_at?: string | null
          last_charge_error?: string | null
          last4?: string | null
          provider: string
          provider_token?: string | null
          recharge_amount?: number
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          added_by?: string | null
          auto_recharge_enabled?: boolean
          brand?: string | null
          created_at?: string
          exp_month?: number | null
          exp_year?: number | null
          id?: string
          is_default?: boolean
          last_charge_at?: string | null
          last_charge_error?: string | null
          last4?: string | null
          provider?: string
          provider_token?: string | null
          recharge_amount?: number
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      payment_sms_outbox: {
        Row: {
          attempts: number
          created_at: string
          last_error: string | null
          order_id: string
          provider_message_id: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          order_id: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          order_id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_sms_outbox_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "grow_payment_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_wa_blocked_groups: {
        Row: {
          chat_id: string
          created_at: string
          instance_id: string
          reason: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          chat_id: string
          created_at?: string
          instance_id: string
          reason?: string | null
          workspace_owner_id: string
        }
        Update: {
          chat_id?: string
          created_at?: string
          instance_id?: string
          reason?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_campaign_followups: {
        Row: {
          batch: string
          created_at: string
          identity: string
          instance_id: string
          mode: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          batch: string
          created_at?: string
          identity: string
          instance_id: string
          mode: string
          workspace_owner_id: string
        }
        Update: {
          batch?: string
          created_at?: string
          identity?: string
          instance_id?: string
          mode?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_campaign_replies: {
        Row: {
          batch: string
          chat_id: string
          created_at: string
          id: string
          identity: string
          incoming_external_id: string
          incoming_text: string
          instance_id: string
          last_error: string | null
          mode: string
          provider_id: string | null
          reply: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          batch: string
          chat_id: string
          created_at?: string
          id?: string
          identity: string
          incoming_external_id: string
          incoming_text: string
          instance_id: string
          last_error?: string | null
          mode: string
          provider_id?: string | null
          reply?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          batch?: string
          chat_id?: string
          created_at?: string
          id?: string
          identity?: string
          incoming_external_id?: string
          incoming_text?: string
          instance_id?: string
          last_error?: string | null
          mode?: string
          provider_id?: string | null
          reply?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_cancel_codes: {
        Row: {
          attempts: number
          code_hash: string
          expires_at: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          expires_at: string
          sent_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          expires_at?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      personal_wa_connection_read_cache: {
        Row: {
          expires_at: string
          instance_id: string
          method: string
          response: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          instance_id: string
          method: string
          response: NonNullable<Json>
        }
        Update: {
          expires_at?: string
          instance_id?: string
          method?: string
          response?: NonNullable<Json>
        }
        Relationships: []
      }
      personal_wa_contact_sync: {
        Row: {
          attempts: number
          completed_at: string | null
          cursor: number
          instance_id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          phase: string
          rows: NonNullable<Json>
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          cursor?: number
          instance_id: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          phase?: string
          rows?: NonNullable<Json>
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          cursor?: number
          instance_id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          phase?: string
          rows?: NonNullable<Json>
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_group_lists: {
        Row: {
          created_at: string
          group_ids: string[]
          id: string
          instance_id: string
          name: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_ids?: string[]
          id?: string
          instance_id: string
          name: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          group_ids?: string[]
          id?: string
          instance_id?: string
          name?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_link_progress: {
        Row: {
          code_issued_at: string | null
          otp_channel: string | null
          otp_sent_at: string | null
          pairing_code: string | null
          phase_started_at: string | null
          phone: string
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          code_issued_at?: string | null
          otp_channel?: string | null
          otp_sent_at?: string | null
          pairing_code?: string | null
          phase_started_at?: string | null
          phone: string
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          code_issued_at?: string | null
          otp_channel?: string | null
          otp_sent_at?: string | null
          pairing_code?: string | null
          phase_started_at?: string | null
          phone?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_phone_verifications: {
        Row: {
          phone: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          phone: string
          user_id: string
          verified_at?: string
        }
        Update: {
          phone?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      personal_wa_recipient_snapshots: {
        Row: {
          instance_id: string
          kind: string
          rows: NonNullable<Json>
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          instance_id: string
          kind: string
          rows?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workspace_owner_id: string
        }
        Update: {
          instance_id?: string
          kind?: string
          rows?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_reply_permissions: {
        Row: {
          daily_hours: Json | null
          days: number[]
          end_time: string
          group_hours: Json | null
          identity: string
          instance_id: string
          mode: string
          start_time: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          daily_hours?: Json | null
          days?: number[]
          end_time?: string
          group_hours?: Json | null
          identity?: string
          instance_id: string
          mode?: string
          start_time?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          daily_hours?: Json | null
          days?: number[]
          end_time?: string
          group_hours?: Json | null
          identity?: string
          instance_id?: string
          mode?: string
          start_time?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_status_audiences: {
        Row: {
          batch: string
          created_at: string
          participants: string[]
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          batch: string
          created_at?: string
          participants?: string[]
          workspace_owner_id: string
        }
        Update: {
          batch?: string
          created_at?: string
          participants?: string[]
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_wa_usage_acceptances: {
        Row: {
          accepted_at: string
          id: string
          phone: string
          rules_version: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          id?: string
          phone: string
          rules_version?: string
          user_id?: string
          workspace_owner_id: string
        }
        Update: {
          accepted_at?: string
          id?: string
          phone?: string
          rules_version?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_whatsapp_accounts: {
        Row: {
          billing_cancelled_at: string | null
          created_at: string
          green_api_instance_id: string | null
          green_api_token: string | null
          id: string
          last_checked_at: string | null
          link_progress: Json | null
          personal_provision_claim: string | null
          personal_provision_until: string | null
          provider_subscription_id: string | null
          qr_phone: string | null
          qr_status: string
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          billing_cancelled_at?: string | null
          created_at?: string
          green_api_instance_id?: string | null
          green_api_token?: string | null
          id?: string
          last_checked_at?: string | null
          link_progress?: Json | null
          personal_provision_claim?: string | null
          personal_provision_until?: string | null
          provider_subscription_id?: string | null
          qr_phone?: string | null
          qr_status?: string
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          billing_cancelled_at?: string | null
          created_at?: string
          green_api_instance_id?: string | null
          green_api_token?: string | null
          id?: string
          last_checked_at?: string | null
          link_progress?: Json | null
          personal_provision_claim?: string | null
          personal_provision_until?: string | null
          provider_subscription_id?: string | null
          qr_phone?: string | null
          qr_status?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_whatsapp_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_whatsapp_accounts_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_whatsapp_campaign_drafts: {
        Row: {
          body: string
          created_at: string
          id: string
          name: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          name: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          name?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      personal_whatsapp_campaign_limits: {
        Row: {
          attempts: number
          day: string
          instance_id: string
          next_batch_at: string
          next_send_at: string
          pause_reason: string | null
          paused: boolean
          status_attempts: number
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          day?: string
          instance_id: string
          next_batch_at?: string
          next_send_at?: string
          pause_reason?: string | null
          paused?: boolean
          status_attempts?: number
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          day?: string
          instance_id?: string
          next_batch_at?: string
          next_send_at?: string
          pause_reason?: string | null
          paused?: boolean
          status_attempts?: number
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_whatsapp_campaign_limits_workspace_owner_id_fkey"
            columns: ["workspace_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_whatsapp_inbound_events: {
        Row: {
          attempts: number
          conversation_id: string
          created_at: string
          external_id: string
          id: string
          instance_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          conversation_id: string
          created_at?: string
          external_id: string
          id?: string
          instance_id: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          attempts?: number
          conversation_id?: string
          created_at?: string
          external_id?: string
          id?: string
          instance_id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_whatsapp_inbound_events_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "wa_monitor_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_whatsapp_message_log: {
        Row: {
          body: string | null
          chat_id: string | null
          created_at: string
          delivery_status: string
          direction: string
          event_type: string
          external_id: string
          id: string
          instance_id: string
          lead_id: string | null
          payload: NonNullable<Json>
          provider_timestamp: string | null
          sender: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          chat_id?: string | null
          created_at?: string
          delivery_status?: string
          direction: string
          event_type: string
          external_id: string
          id?: string
          instance_id: string
          lead_id?: string | null
          payload?: NonNullable<Json>
          provider_timestamp?: string | null
          sender?: string | null
          workspace_owner_id: string
        }
        Update: {
          body?: string | null
          chat_id?: string | null
          created_at?: string
          delivery_status?: string
          direction?: string
          event_type?: string
          external_id?: string
          id?: string
          instance_id?: string
          lead_id?: string | null
          payload?: NonNullable<Json>
          provider_timestamp?: string | null
          sender?: string | null
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_whatsapp_message_log_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_whatsapp_requests: {
        Row: {
          admin_notified_at: string | null
          admin_notify_error: string | null
          created_at: string
          id: string
          order_id: string | null
          personal_account_id: string | null
          phone: string
          status: string
          updated_at: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notified_at?: string | null
          admin_notify_error?: string | null
          created_at?: string
          id?: string
          order_id?: string | null
          personal_account_id?: string | null
          phone: string
          status?: string
          updated_at?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          admin_notified_at?: string | null
          admin_notify_error?: string | null
          created_at?: string
          id?: string
          order_id?: string | null
          personal_account_id?: string | null
          phone?: string
          status?: string
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_whatsapp_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "grow_payment_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_whatsapp_requests_personal_account_id_fkey"
            columns: ["personal_account_id"]
            isOneToOne: false
            referencedRelation: "personal_whatsapp_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_whatsapp_trials: {
        Row: {
          activated_at: string | null
          admin_notified_at: string | null
          admin_notify_attempt_at: string | null
          admin_notify_error: string | null
          cleanup_error: string | null
          cleanup_lease_until: string | null
          expires_at: string
          instance_id: string | null
          messages_used: number
          next_cleanup_at: string
          phone: string
          provider_deleted_at: string | null
          provision_lease_until: string | null
          started_at: string
          status: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          admin_notified_at?: string | null
          admin_notify_attempt_at?: string | null
          admin_notify_error?: string | null
          cleanup_error?: string | null
          cleanup_lease_until?: string | null
          expires_at?: string
          instance_id?: string | null
          messages_used?: number
          next_cleanup_at?: string
          phone: string
          provider_deleted_at?: string | null
          provision_lease_until?: string | null
          started_at?: string
          status?: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          activated_at?: string | null
          admin_notified_at?: string | null
          admin_notify_attempt_at?: string | null
          admin_notify_error?: string | null
          cleanup_error?: string | null
          cleanup_lease_until?: string | null
          expires_at?: string
          instance_id?: string | null
          messages_used?: number
          next_cleanup_at?: string
          phone?: string
          provider_deleted_at?: string | null
          provision_lease_until?: string | null
          started_at?: string
          status?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          contact_limit: number
          created_at: string
          display_name: string
          id: string
          monthly_price_ils: number
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          contact_limit?: number
          created_at?: string
          display_name: string
          id?: string
          monthly_price_ils?: number
          name: string
          sort_order?: number
        }
        Update: {
          contact_limit?: number
          created_at?: string
          display_name?: string
          id?: string
          monthly_price_ils?: number
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      platform_branding: {
        Row: {
          agency_name: string
          brokerage_license: string | null
          brokerage_name: string | null
          id: boolean
          landscape_logo_url: string | null
          logo_url: string | null
          office_address: string | null
          public_email: string | null
          service_areas: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agency_name?: string
          brokerage_license?: string | null
          brokerage_name?: string | null
          id?: boolean
          landscape_logo_url?: string | null
          logo_url?: string | null
          office_address?: string | null
          public_email?: string | null
          service_areas?: string[]
          updated_at?: string
        }
        Update: {
          agency_name?: string
          brokerage_license?: string | null
          brokerage_name?: string | null
          id?: boolean
          landscape_logo_url?: string | null
          logo_url?: string | null
          office_address?: string | null
          public_email?: string | null
          service_areas?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      platform_oauth_apps: {
        Row: {
          client_id: string | null
          client_secret: string | null
          created_at: string
          id: string
          notes: string | null
          platform: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          client_secret?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          platform: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string | null
          client_secret?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          platform?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_private_settings: {
        Row: {
          green_partner_token: string | null
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          green_partner_token?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          green_partner_token?: string | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_service_credentials: {
        Row: {
          key: string
          last_check_message: string | null
          last_check_status: string | null
          last_checked_at: string | null
          updated_at: string
          updated_by: string | null
          value_encrypted: string
        }
        ComputedFields: never
        Insert: {
          key: string
          last_check_message?: string | null
          last_check_status?: string | null
          last_checked_at?: string | null
          updated_at?: string
          updated_by?: string | null
          value_encrypted: string
        }
        Update: {
          key?: string
          last_check_message?: string | null
          last_check_status?: string | null
          last_checked_at?: string | null
          updated_at?: string
          updated_by?: string | null
          value_encrypted?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          ai_paused: boolean
          ai_paused_at: string | null
          ai_paused_reason: string | null
          created_at: string
          enable_ai_autopilot: boolean
          enable_auto_followups: boolean
          enable_broker_referrals: boolean
          enable_client_portal: boolean
          enable_community_broadcasts: boolean
          enable_featured_listings: boolean
          enable_pending_extraction: boolean
          enable_voice_calls: boolean
          extra: NonNullable<Json>
          id: string
          rita_mode: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_paused?: boolean
          ai_paused_at?: string | null
          ai_paused_reason?: string | null
          created_at?: string
          enable_ai_autopilot?: boolean
          enable_auto_followups?: boolean
          enable_broker_referrals?: boolean
          enable_client_portal?: boolean
          enable_community_broadcasts?: boolean
          enable_featured_listings?: boolean
          enable_pending_extraction?: boolean
          enable_voice_calls?: boolean
          extra?: NonNullable<Json>
          id?: string
          rita_mode?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_paused?: boolean
          ai_paused_at?: string | null
          ai_paused_reason?: string | null
          created_at?: string
          enable_ai_autopilot?: boolean
          enable_auto_followups?: boolean
          enable_broker_referrals?: boolean
          enable_client_portal?: boolean
          enable_community_broadcasts?: boolean
          enable_featured_listings?: boolean
          enable_pending_extraction?: boolean
          enable_voice_calls?: boolean
          extra?: NonNullable<Json>
          id?: string
          rita_mode?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_system_settings: {
        Row: {
          broker_nonresponse_template_name: string | null
          daily_bonus_credits: number
          id: boolean
          monthly_free_credits: number
          personal_wa_trial_days: number
          platform_mode: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          broker_nonresponse_template_name?: string | null
          daily_bonus_credits?: number
          id?: boolean
          monthly_free_credits?: number
          personal_wa_trial_days?: number
          platform_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          broker_nonresponse_template_name?: string | null
          daily_bonus_credits?: number
          id?: boolean
          monthly_free_credits?: number
          personal_wa_trial_days?: number
          platform_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pricing_plans: {
        Row: {
          created_at: string
          description_he: string | null
          features: NonNullable<Json>
          id: string
          included_ai_touchpoints: number
          included_sms: number
          included_voice_minutes: number
          included_whatsapp: number
          is_active: boolean
          mandates_target: number
          monthly_price: number
          name_he: string
          setup_fee: number
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description_he?: string | null
          features?: NonNullable<Json>
          id?: string
          included_ai_touchpoints: number
          included_sms: number
          included_voice_minutes: number
          included_whatsapp: number
          is_active?: boolean
          mandates_target: number
          monthly_price: number
          name_he: string
          setup_fee?: number
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          description_he?: string | null
          features?: NonNullable<Json>
          id?: string
          included_ai_touchpoints?: number
          included_sms?: number
          included_voice_minutes?: number
          included_whatsapp?: number
          is_active?: boolean
          mandates_target?: number
          monthly_price?: number
          name_he?: string
          setup_fee?: number
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active_workspace_owner_id: string | null
          archived_at: string | null
          auto_reply_negative: boolean
          auto_reply_positive: boolean
          avatar_url: string | null
          broker_byline: string | null
          broker_license_number: string | null
          city: string | null
          created_at: string
          created_by_super_admin: boolean
          direct_channels: NonNullable<Json>
          email: string | null
          email_alias: string | null
          email_provider: string
          full_name: string | null
          gender: string | null
          id: string
          imported_public_bio: string | null
          is_suspended: boolean
          is_unlimited: boolean
          last_sign_in_at: string | null
          locked_broker_city: string | null
          locked_broker_name: string | null
          partner_terms_accepted_at: string | null
          partner_terms_version: string | null
          phone: string | null
          plan_status: string
          primary_user_type: string | null
          public_bio: string | null
          referral_code: string | null
          service_areas: string[]
          signup_details: NonNullable<Json>
          signup_source: Json | null
          terms_accepted_at: string | null
          terms_version: string | null
          trial_end_date: string | null
          trial_start_date: string
          trust_score: number | null
          updated_at: string
          wallet_balance_agorot: number
          whatsapp_provider: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          active_workspace_owner_id?: string | null
          archived_at?: string | null
          auto_reply_negative?: boolean
          auto_reply_positive?: boolean
          avatar_url?: string | null
          broker_byline?: string | null
          broker_license_number?: string | null
          city?: string | null
          created_at?: string
          created_by_super_admin?: boolean
          direct_channels?: NonNullable<Json>
          email?: string | null
          email_alias?: string | null
          email_provider?: string
          full_name?: string | null
          gender?: string | null
          id: string
          imported_public_bio?: string | null
          is_suspended?: boolean
          is_unlimited?: boolean
          last_sign_in_at?: string | null
          locked_broker_city?: string | null
          locked_broker_name?: string | null
          partner_terms_accepted_at?: string | null
          partner_terms_version?: string | null
          phone?: string | null
          plan_status?: string
          primary_user_type?: string | null
          public_bio?: string | null
          referral_code?: string | null
          service_areas?: string[]
          signup_details?: NonNullable<Json>
          signup_source?: Json | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          trial_end_date?: string | null
          trial_start_date?: string
          trust_score?: number | null
          updated_at?: string
          wallet_balance_agorot?: number
          whatsapp_provider?: string
          workspace_owner_id?: string | null
        }
        Update: {
          active_workspace_owner_id?: string | null
          archived_at?: string | null
          auto_reply_negative?: boolean
          auto_reply_positive?: boolean
          avatar_url?: string | null
          broker_byline?: string | null
          broker_license_number?: string | null
          city?: string | null
          created_at?: string
          created_by_super_admin?: boolean
          direct_channels?: NonNullable<Json>
          email?: string | null
          email_alias?: string | null
          email_provider?: string
          full_name?: string | null
          gender?: string | null
          id?: string
          imported_public_bio?: string | null
          is_suspended?: boolean
          is_unlimited?: boolean
          last_sign_in_at?: string | null
          locked_broker_city?: string | null
          locked_broker_name?: string | null
          partner_terms_accepted_at?: string | null
          partner_terms_version?: string | null
          phone?: string | null
          plan_status?: string
          primary_user_type?: string | null
          public_bio?: string | null
          referral_code?: string | null
          service_areas?: string[]
          signup_details?: NonNullable<Json>
          signup_source?: Json | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          trial_end_date?: string | null
          trial_start_date?: string
          trust_score?: number | null
          updated_at?: string
          wallet_balance_agorot?: number
          whatsapp_provider?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      property_shares: {
        Row: {
          broker_wa: string | null
          created_at: string
          expires_at: string | null
          external_snapshot: Json | null
          id: string
          lead_phone: string | null
          listing_id: string | null
          owner_id: string
          token: string
          updated_at: string
          views_count: number
          workspace_name: string | null
        }
        ComputedFields: never
        Insert: {
          broker_wa?: string | null
          created_at?: string
          expires_at?: string | null
          external_snapshot?: Json | null
          id?: string
          lead_phone?: string | null
          listing_id?: string | null
          owner_id: string
          token: string
          updated_at?: string
          views_count?: number
          workspace_name?: string | null
        }
        Update: {
          broker_wa?: string | null
          created_at?: string
          expires_at?: string | null
          external_snapshot?: Json | null
          id?: string
          lead_phone?: string | null
          listing_id?: string | null
          owner_id?: string
          token?: string
          updated_at?: string
          views_count?: number
          workspace_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "property_shares_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      property_tours: {
        Row: {
          client_email: string | null
          client_name: string
          client_phone: string
          created_at: string
          ends_at: string | null
          feedback_sent: boolean
          feedback_sent_at: string | null
          google_event_id: string | null
          google_event_link: string | null
          google_sync_status: string | null
          google_synced_at: string | null
          id: string
          lead_id: string | null
          lifecycle_stage: string
          listing_id: string | null
          location: string | null
          metadata: NonNullable<Json>
          notes: string | null
          owner_id: string
          property_address: string | null
          property_title: string | null
          reminder_minutes: number[]
          reminder_sent: boolean
          reminder_sent_at: string | null
          scheduled_at: string
          share_token: string | null
          status: string
          timezone: string
          updated_at: string
          whatsapp_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_email?: string | null
          client_name: string
          client_phone: string
          created_at?: string
          ends_at?: string | null
          feedback_sent?: boolean
          feedback_sent_at?: string | null
          google_event_id?: string | null
          google_event_link?: string | null
          google_sync_status?: string | null
          google_synced_at?: string | null
          id?: string
          lead_id?: string | null
          lifecycle_stage?: string
          listing_id?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          notes?: string | null
          owner_id: string
          property_address?: string | null
          property_title?: string | null
          reminder_minutes?: number[]
          reminder_sent?: boolean
          reminder_sent_at?: string | null
          scheduled_at: string
          share_token?: string | null
          status?: string
          timezone?: string
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Update: {
          client_email?: string | null
          client_name?: string
          client_phone?: string
          created_at?: string
          ends_at?: string | null
          feedback_sent?: boolean
          feedback_sent_at?: string | null
          google_event_id?: string | null
          google_event_link?: string | null
          google_sync_status?: string | null
          google_synced_at?: string | null
          id?: string
          lead_id?: string | null
          lifecycle_stage?: string
          listing_id?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          notes?: string | null
          owner_id?: string
          property_address?: string | null
          property_title?: string | null
          reminder_minutes?: number[]
          reminder_sent?: boolean
          reminder_sent_at?: string | null
          scheduled_at?: string
          share_token?: string | null
          status?: string
          timezone?: string
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Relationships: []
      }
      public_listing_interest: {
        Row: {
          access_token: string
          callback_window: string | null
          created_at: string
          id: string
          intent: string | null
          lead_id: string | null
          listing_id: string
          rita_engaged_at: string | null
          unlocked_at: string | null
          updated_at: string
          visitor_name: string
          visitor_phone: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          callback_window?: string | null
          created_at?: string
          id?: string
          intent?: string | null
          lead_id?: string | null
          listing_id: string
          rita_engaged_at?: string | null
          unlocked_at?: string | null
          updated_at?: string
          visitor_name: string
          visitor_phone: string
          workspace_owner_id: string
        }
        Update: {
          access_token?: string
          callback_window?: string | null
          created_at?: string
          id?: string
          intent?: string | null
          lead_id?: string | null
          listing_id?: string
          rita_engaged_at?: string | null
          unlocked_at?: string | null
          updated_at?: string
          visitor_name?: string
          visitor_phone?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_listing_interest_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "public_listing_interest_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      published_post_footer_allocations: {
        Row: {
          created_at: string
          ordinal: number
          publication_key: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ordinal: number
          publication_key: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          ordinal?: number
          publication_key?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      quick_message_templates: {
        Row: {
          body: string
          channel: string
          created_at: string
          id: string
          is_active: boolean
          scope: string
          sort_order: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          scope?: string
          sort_order?: number
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          is_active?: boolean
          scope?: string
          sort_order?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          converted_at: string | null
          created_at: string
          fraud_flag: boolean
          id: string
          referral_code: string | null
          referred_user_id: string
          referrer_id: string
          reward_granted: boolean
          status: string
        }
        ComputedFields: never
        Insert: {
          converted_at?: string | null
          created_at?: string
          fraud_flag?: boolean
          id?: string
          referral_code?: string | null
          referred_user_id: string
          referrer_id: string
          reward_granted?: boolean
          status?: string
        }
        Update: {
          converted_at?: string | null
          created_at?: string
          fraud_flag?: boolean
          id?: string
          referral_code?: string | null
          referred_user_id?: string
          referrer_id?: string
          reward_granted?: boolean
          status?: string
        }
        Relationships: []
      }
      rita_call_contexts: {
        Row: {
          agency_name: string
          agent_name: string
          conversation_id: string | null
          created_at: string
          direction: string
          dynamic_variables: NonNullable<Json>
          full_name: string | null
          id: string
          lead_id: string | null
          lead_phone: string | null
          matched_property_ids: string[]
          property_context: NonNullable<Json>
          property_id: string | null
          provider_call_id: string | null
          qualification: NonNullable<Json>
          source: string
          source_context: NonNullable<Json>
          status: string
          transcript_summary: string | null
          updated_at: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          agency_name?: string
          agent_name?: string
          conversation_id?: string | null
          created_at?: string
          direction: string
          dynamic_variables?: NonNullable<Json>
          full_name?: string | null
          id?: string
          lead_id?: string | null
          lead_phone?: string | null
          matched_property_ids?: string[]
          property_context?: NonNullable<Json>
          property_id?: string | null
          provider_call_id?: string | null
          qualification?: NonNullable<Json>
          source: string
          source_context?: NonNullable<Json>
          status?: string
          transcript_summary?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Update: {
          agency_name?: string
          agent_name?: string
          conversation_id?: string | null
          created_at?: string
          direction?: string
          dynamic_variables?: NonNullable<Json>
          full_name?: string | null
          id?: string
          lead_id?: string | null
          lead_phone?: string | null
          matched_property_ids?: string[]
          property_context?: NonNullable<Json>
          property_id?: string | null
          provider_call_id?: string | null
          qualification?: NonNullable<Json>
          source?: string
          source_context?: NonNullable<Json>
          status?: string
          transcript_summary?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rita_call_contexts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rita_call_contexts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_callbacks: {
        Row: {
          created_at: string
          due_at: string
          error: string | null
          id: string
          message: string
          message_id: string | null
          phone: string
          sent_at: string | null
          source_message_id: string | null
          status: string
          user_id: string
          via: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_at: string
          error?: string | null
          id?: string
          message: string
          message_id?: string | null
          phone: string
          sent_at?: string | null
          source_message_id?: string | null
          status?: string
          user_id: string
          via?: string | null
        }
        Update: {
          created_at?: string
          due_at?: string
          error?: string | null
          id?: string
          message?: string
          message_id?: string | null
          phone?: string
          sent_at?: string | null
          source_message_id?: string | null
          status?: string
          user_id?: string
          via?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rita_callbacks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_chat_gateway_state: {
        Row: {
          blocked: boolean
          error_message: string | null
          error_status: number | null
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          error_message?: string | null
          error_status?: number | null
          id?: boolean
          updated_at?: string
        }
        Update: {
          blocked?: boolean
          error_message?: string | null
          error_status?: number | null
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      rita_chat_interactions: {
        Row: {
          action: string
          created_at: string
          delivered: boolean
          error_message: string | null
          group_id: string | null
          id: string
          lead_id: string | null
          model: string | null
          peer_id: string | null
          prompt: string
          requested_by: string
          response: string | null
          run_id: string | null
          source_message_id: string | null
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          delivered?: boolean
          error_message?: string | null
          group_id?: string | null
          id?: string
          lead_id?: string | null
          model?: string | null
          peer_id?: string | null
          prompt: string
          requested_by: string
          response?: string | null
          run_id?: string | null
          source_message_id?: string | null
          status?: string
          workspace_owner_id: string
        }
        Update: {
          action?: string
          created_at?: string
          delivered?: boolean
          error_message?: string | null
          group_id?: string | null
          id?: string
          lead_id?: string | null
          model?: string | null
          peer_id?: string | null
          prompt?: string
          requested_by?: string
          response?: string | null
          run_id?: string | null
          source_message_id?: string | null
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rita_chat_interactions_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "community_chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rita_chat_interactions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rita_chat_interactions_peer_id_fkey"
            columns: ["peer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rita_chat_interactions_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_conversation_actions: {
        Row: {
          created_at: string
          id: string
          interaction_id: string
          kind: string
          label: string
          operation_key: string
          payload: NonNullable<Json>
          requested_by: string
          result: Json | null
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          interaction_id: string
          kind: string
          label: string
          operation_key: string
          payload: NonNullable<Json>
          requested_by: string
          result?: Json | null
          status?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          interaction_id?: string
          kind?: string
          label?: string
          operation_key?: string
          payload?: NonNullable<Json>
          requested_by?: string
          result?: Json | null
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rita_conversation_actions_interaction_id_fkey"
            columns: ["interaction_id"]
            isOneToOne: false
            referencedRelation: "rita_chat_interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rita_conversation_actions_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_human_handoffs: {
        Row: {
          created_at: string
          dedupe_key: string
          id: string
          lead_id: string | null
          requester_name: string | null
          requester_phone: string | null
          required_action: string
          source_channel: string
          status: string
          summary: string
          updated_at: string
          whatsapp_result: NonNullable<Json>
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          id?: string
          lead_id?: string | null
          requester_name?: string | null
          requester_phone?: string | null
          required_action?: string
          source_channel: string
          status?: string
          summary?: string
          updated_at?: string
          whatsapp_result?: NonNullable<Json>
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          id?: string
          lead_id?: string | null
          requester_name?: string | null
          requester_phone?: string | null
          required_action?: string
          source_channel?: string
          status?: string
          summary?: string
          updated_at?: string
          whatsapp_result?: NonNullable<Json>
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      rita_live_messages: {
        Row: {
          channel: string | null
          content: string
          created_at: string
          delivery_error: Json | null
          delivery_status: string | null
          delivery_status_at: string | null
          external_id: string | null
          id: string
          kind: string | null
          media: Json | null
          role: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          content: string
          created_at?: string
          delivery_error?: Json | null
          delivery_status?: string | null
          delivery_status_at?: string | null
          external_id?: string | null
          id?: string
          kind?: string | null
          media?: Json | null
          role: string
          session_id: string
        }
        Update: {
          channel?: string | null
          content?: string
          created_at?: string
          delivery_error?: Json | null
          delivery_status?: string | null
          delivery_status_at?: string | null
          external_id?: string | null
          id?: string
          kind?: string | null
          media?: Json | null
          role?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rita_live_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "rita_live_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_live_sessions: {
        Row: {
          channel: string
          created_at: string
          handled_by: string | null
          id: string
          last_message: string | null
          last_message_at: string
          last_role: string | null
          mode: string
          phone: string | null
          user_id: string | null
          visitor_token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          handled_by?: string | null
          id?: string
          last_message?: string | null
          last_message_at?: string
          last_role?: string | null
          mode?: string
          phone?: string | null
          user_id?: string | null
          visitor_token_hash?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          handled_by?: string | null
          id?: string
          last_message?: string | null
          last_message_at?: string
          last_role?: string | null
          mode?: string
          phone?: string | null
          user_id?: string | null
          visitor_token_hash?: string | null
        }
        Relationships: []
      }
      rita_ordered_whatsapp_sends: {
        Row: {
          created_at: string
          error: string | null
          flow_key: string
          phone: string
          provider_message_id: string | null
          status: string
          step: string
          updated_at: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          flow_key: string
          phone: string
          provider_message_id?: string | null
          status?: string
          step: string
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          flow_key?: string
          phone?: string
          provider_message_id?: string | null
          status?: string
          step?: string
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      rita_push_prefs: {
        Row: {
          asked_at: string | null
          channel: string
          phone: string | null
          preferred_window: string
          status: string
          topics: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asked_at?: string | null
          channel?: string
          phone?: string | null
          preferred_window?: string
          status?: string
          topics?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          asked_at?: string | null
          channel?: string
          phone?: string | null
          preferred_window?: string
          status?: string
          topics?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rita_scheduled_invites: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          result: Json | null
          send_at: string
          sent_at: string | null
          status: string
          template: string | null
          text: string
          user_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          result?: Json | null
          send_at: string
          sent_at?: string | null
          status?: string
          template?: string | null
          text: string
          user_id: string
          via?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          result?: Json | null
          send_at?: string
          sent_at?: string | null
          status?: string
          template?: string | null
          text?: string
          user_id?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "rita_scheduled_invites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_stall_followups: {
        Row: {
          attempt: number
          claimed_at: string
          error: string | null
          id: string
          message_id: string | null
          offer: string | null
          sent_at: string | null
          since_user_at: string
          status: string
          user_id: string
          via: string | null
        }
        ComputedFields: never
        Insert: {
          attempt: number
          claimed_at?: string
          error?: string | null
          id?: string
          message_id?: string | null
          offer?: string | null
          sent_at?: string | null
          since_user_at: string
          status?: string
          user_id: string
          via?: string | null
        }
        Update: {
          attempt?: number
          claimed_at?: string
          error?: string | null
          id?: string
          message_id?: string | null
          offer?: string | null
          sent_at?: string | null
          since_user_at?: string
          status?: string
          user_id?: string
          via?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rita_stall_followups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_stall_retro: {
        Row: {
          call_after: string | null
          call_armed_at: string | null
          created_at: string
          error: string | null
          message_id: string | null
          send_after: string
          send_message: boolean
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          call_after?: string | null
          call_armed_at?: string | null
          created_at?: string
          error?: string | null
          message_id?: string | null
          send_after: string
          send_message?: boolean
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          call_after?: string | null
          call_armed_at?: string | null
          created_at?: string
          error?: string | null
          message_id?: string | null
          send_after?: string
          send_message?: boolean
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      rita_team_answers: {
        Row: {
          active: boolean
          answer: string
          created_at: string
          created_by: string | null
          id: string
          notification_id: string | null
          question: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          answer: string
          created_at?: string
          created_by?: string | null
          id?: string
          notification_id?: string | null
          question: string
        }
        Update: {
          active?: boolean
          answer?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notification_id?: string | null
          question?: string
        }
        Relationships: []
      }
      rita_voice_runtime: {
        Row: {
          agent_id: string
          agent_phone_number_id: string
          created_at: string
          id: boolean
          phone_number: string
          pronunciation_dictionaries: NonNullable<Json>
          tool_id: string | null
          tool_secret_id: string | null
          updated_at: string
          webhook_id: string | null
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          agent_phone_number_id: string
          created_at?: string
          id?: boolean
          phone_number: string
          pronunciation_dictionaries?: NonNullable<Json>
          tool_id?: string | null
          tool_secret_id?: string | null
          updated_at?: string
          webhook_id?: string | null
          webhook_secret?: string | null
        }
        Update: {
          agent_id?: string
          agent_phone_number_id?: string
          created_at?: string
          id?: boolean
          phone_number?: string
          pronunciation_dictionaries?: NonNullable<Json>
          tool_id?: string | null
          tool_secret_id?: string | null
          updated_at?: string
          webhook_id?: string | null
          webhook_secret?: string | null
        }
        Relationships: []
      }
      rita_whatsapp_link_sends: {
        Row: {
          context_id: string
          created_at: string
          dedupe_key: string
          error: string | null
          id: string
          message: string
          phone_number: string
          property_ids: string[]
          provider_message_id: string | null
          status: string
          status_history: NonNullable<Json>
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          context_id: string
          created_at?: string
          dedupe_key: string
          error?: string | null
          id?: string
          message: string
          phone_number: string
          property_ids: string[]
          provider_message_id?: string | null
          status?: string
          status_history?: NonNullable<Json>
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          context_id?: string
          created_at?: string
          dedupe_key?: string
          error?: string | null
          id?: string
          message?: string
          phone_number?: string
          property_ids?: string[]
          provider_message_id?: string | null
          status?: string
          status_history?: NonNullable<Json>
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rita_whatsapp_link_sends_context_id_fkey"
            columns: ["context_id"]
            isOneToOne: false
            referencedRelation: "rita_call_contexts"
            referencedColumns: ["id"]
          },
        ]
      }
      rita_whatsapp_status_inbox: {
        Row: {
          delivery_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          delivery_id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
      rita_window_nudge_settings: {
        Row: {
          after_hours: number
          as_who: string
          enabled: boolean
          hours_before: number
          id: boolean
          updated_at: string
          updated_by: string | null
          via: string
        }
        ComputedFields: never
        Insert: {
          after_hours?: number
          as_who?: string
          enabled?: boolean
          hours_before?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          via?: string
        }
        Update: {
          after_hours?: number
          as_who?: string
          enabled?: boolean
          hours_before?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          via?: string
        }
        Relationships: []
      }
      rita_window_nudges: {
        Row: {
          anchor_message_id: string
          created_at: string
          message_id: string | null
          reason: string | null
          session_id: string
          status: string
          text: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anchor_message_id: string
          created_at?: string
          message_id?: string | null
          reason?: string | null
          session_id: string
          status: string
          text?: string | null
          user_id?: string | null
        }
        Update: {
          anchor_message_id?: string
          created_at?: string
          message_id?: string | null
          reason?: string | null
          session_id?: string
          status?: string
          text?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      rotating_messages: {
        Row: {
          action_path: string | null
          created_at: string
          id: string
          is_active: boolean
          message_text: string
          role_key: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          action_path?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          message_text: string
          role_key: string
          sort_order?: number
        }
        Update: {
          action_path?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          message_text?: string
          role_key?: string
          sort_order?: number
        }
        Relationships: []
      }
      scheduled_items: {
        Row: {
          approval_queue_id: string | null
          channel: string
          content: string
          created_at: string
          daily_limit: number
          drip_enabled: boolean
          google_event_id: string | null
          google_event_link: string | null
          id: string
          item_type: string
          metadata: NonNullable<Json>
          scheduled_for: string
          send_window_end: string
          send_window_start: string
          sent_count: number
          stagger_max_minutes: number
          stagger_min_minutes: number
          status: string
          target_audience: string | null
          title: string
          total_recipients: number
          updated_at: string
          user_id: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_queue_id?: string | null
          channel?: string
          content: string
          created_at?: string
          daily_limit?: number
          drip_enabled?: boolean
          google_event_id?: string | null
          google_event_link?: string | null
          id?: string
          item_type?: string
          metadata?: NonNullable<Json>
          scheduled_for: string
          send_window_end?: string
          send_window_start?: string
          sent_count?: number
          stagger_max_minutes?: number
          stagger_min_minutes?: number
          status?: string
          target_audience?: string | null
          title: string
          total_recipients?: number
          updated_at?: string
          user_id: string
          workspace_owner_id?: string | null
        }
        Update: {
          approval_queue_id?: string | null
          channel?: string
          content?: string
          created_at?: string
          daily_limit?: number
          drip_enabled?: boolean
          google_event_id?: string | null
          google_event_link?: string | null
          id?: string
          item_type?: string
          metadata?: NonNullable<Json>
          scheduled_for?: string
          send_window_end?: string
          send_window_start?: string
          sent_count?: number
          stagger_max_minutes?: number
          stagger_min_minutes?: number
          status?: string
          target_audience?: string | null
          title?: string
          total_recipients?: number
          updated_at?: string
          user_id?: string
          workspace_owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_items_approval_queue_id_fkey"
            columns: ["approval_queue_id"]
            isOneToOne: false
            referencedRelation: "approval_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduler_locks: {
        Row: {
          created_at: string
          job_name: string
          last_error: string | null
          last_run_at: string | null
          locked_by: string | null
          locked_until: string
          paused: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_name: string
          last_error?: string | null
          last_run_at?: string | null
          locked_by?: string | null
          locked_until?: string
          paused?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          job_name?: string
          last_error?: string | null
          last_run_at?: string | null
          locked_by?: string | null
          locked_until?: string
          paused?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      scraping_response_cache: {
        Row: {
          cache_key: string
          fetched_at: string | null
          lease_token: string | null
          lease_until: string | null
          payload: string | null
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          fetched_at?: string | null
          lease_token?: string | null
          lease_until?: string | null
          payload?: string | null
        }
        Update: {
          cache_key?: string
          fetched_at?: string | null
          lease_token?: string | null
          lease_until?: string | null
          payload?: string | null
        }
        Relationships: []
      }
      scraping_usage_events: {
        Row: {
          created_at: string
          duration_ms: number
          feature: string
          http_status: number | null
          id: string
          operation: string
          outcome: string
          response_bytes: number
          target_hash: string | null
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number
          feature: string
          http_status?: number | null
          id?: string
          operation: string
          outcome?: string
          response_bytes?: number
          target_hash?: string | null
          workspace_owner_id?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number
          feature?: string
          http_status?: number | null
          id?: string
          operation?: string
          outcome?: string
          response_bytes?: number
          target_hash?: string | null
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      service_toggles: {
        Row: {
          config: Json | null
          created_at: string
          enabled: boolean
          id: string
          service_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: Json | null
          created_at?: string
          enabled?: boolean
          id?: string
          service_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: Json | null
          created_at?: string
          enabled?: boolean
          id?: string
          service_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      short_links: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          lead_id: string | null
          source: string
          target: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          lead_id?: string | null
          source: string
          target: string
          user_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          lead_id?: string | null
          source?: string
          target?: string
          user_id?: string | null
        }
        Relationships: []
      }
      short_urls: {
        Row: {
          clicks: number
          created_at: string
          created_by: string | null
          last_click_at: string | null
          long_url: string
          property_id: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          created_at?: string
          created_by?: string | null
          last_click_at?: string | null
          long_url: string
          property_id?: string | null
          slug: string
        }
        Update: {
          clicks?: number
          created_at?: string
          created_by?: string | null
          last_click_at?: string | null
          long_url?: string
          property_id?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "short_urls_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      signup_admin_alerts: {
        Row: {
          error: string | null
          sent_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          sent_at?: string
          status?: string
          user_id: string
        }
        Update: {
          error?: string | null
          sent_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      signup_bonus_grants: {
        Row: {
          created_at: string
          credits: number
          transaction_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits: number
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          credits?: number
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      signup_bonus_settings: {
        Row: {
          bonus_credits: number
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bonus_credits?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bonus_credits?: number
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_connections: {
        Row: {
          connected_at: string | null
          created_at: string
          created_by: string | null
          credentials: NonNullable<Json>
          display_name: string
          encrypted_session: string | null
          id: string
          is_connected: boolean
          last_test_at: string | null
          last_test_message: string | null
          last_test_status: string | null
          platform: string
          session_method: string | null
          updated_at: string
          workspace_owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          created_at?: string
          created_by?: string | null
          credentials?: NonNullable<Json>
          display_name: string
          encrypted_session?: string | null
          id?: string
          is_connected?: boolean
          last_test_at?: string | null
          last_test_message?: string | null
          last_test_status?: string | null
          platform: string
          session_method?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Update: {
          connected_at?: string | null
          created_at?: string
          created_by?: string | null
          credentials?: NonNullable<Json>
          display_name?: string
          encrypted_session?: string | null
          id?: string
          is_connected?: boolean
          last_test_at?: string | null
          last_test_message?: string | null
          last_test_status?: string | null
          platform?: string
          session_method?: string | null
          updated_at?: string
          workspace_owner_id?: string | null
        }
        Relationships: []
      }
      social_draft_batches: {
        Row: {
          drafts_used: number
          pending_request: string | null
          pending_until: string | null
          platform: string
          target_key: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          drafts_used?: number
          pending_request?: string | null
          pending_until?: string | null
          platform: string
          target_key: string
          workspace_owner_id: string
        }
        Update: {
          drafts_used?: number
          pending_request?: string | null
          pending_until?: string | null
          platform?: string
          target_key?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      social_draft_requests: {
        Row: {
          content: string | null
          created_at: string
          id: string
          platform: string
          status: string
          target_key: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          id: string
          platform: string
          status?: string
          target_key: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          platform?: string
          status?: string
          target_key?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      social_listening_events: {
        Row: {
          ai_reasoning: string | null
          author_handle: string | null
          bot_likelihood: number
          content: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          response_strategies: NonNullable<Json>
          risk_score: number
          sentiment_category: string
          source_platform: string
          source_type: string
          source_url: string | null
          topic: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_reasoning?: string | null
          author_handle?: string | null
          bot_likelihood?: number
          content: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          response_strategies?: NonNullable<Json>
          risk_score?: number
          sentiment_category?: string
          source_platform?: string
          source_type?: string
          source_url?: string | null
          topic?: string | null
          user_id: string
        }
        Update: {
          ai_reasoning?: string | null
          author_handle?: string | null
          bot_likelihood?: number
          content?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          response_strategies?: NonNullable<Json>
          risk_score?: number
          sentiment_category?: string
          source_platform?: string
          source_type?: string
          source_url?: string | null
          topic?: string | null
          user_id?: string
        }
        Relationships: []
      }
      speed_to_lead_settings: {
        Row: {
          created_at: string
          followup_body: string
          followup_delay_minutes: number
          followup_enabled: boolean
          greeting_body: string
          greeting_enabled: boolean
          quiet_hours_end: number
          quiet_hours_start: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          followup_body?: string
          followup_delay_minutes?: number
          followup_enabled?: boolean
          greeting_body?: string
          greeting_enabled?: boolean
          quiet_hours_end?: number
          quiet_hours_start?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          followup_body?: string
          followup_delay_minutes?: number
          followup_enabled?: boolean
          greeting_body?: string
          greeting_enabled?: boolean
          quiet_hours_end?: number
          quiet_hours_start?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      system_health_settings: {
        Row: {
          alert_cooldown_minutes: number
          alert_email: string | null
          alert_whatsapp_phone: string | null
          id: number
          monitored_integrations: string[]
        }
        ComputedFields: never
        Insert: {
          alert_cooldown_minutes?: number
          alert_email?: string | null
          alert_whatsapp_phone?: string | null
          id?: number
          monitored_integrations?: string[]
        }
        Update: {
          alert_cooldown_minutes?: number
          alert_email?: string | null
          alert_whatsapp_phone?: string | null
          id?: number
          monitored_integrations?: string[]
        }
        Relationships: []
      }
      system_intelligence_kb: {
        Row: {
          actor_role: string
          created_at: string
          created_by: string | null
          embedding: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          metadata: NonNullable<Json>
          raw_input: string | null
          rule_text: string
          signal: string
          source: string
          updated_at: string
          weight: number
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          actor_role?: string
          created_at?: string
          created_by?: string | null
          embedding?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          metadata?: NonNullable<Json>
          raw_input?: string | null
          rule_text: string
          signal?: string
          source?: string
          updated_at?: string
          weight?: number
          workspace_owner_id: string
        }
        Update: {
          actor_role?: string
          created_at?: string
          created_by?: string | null
          embedding?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          metadata?: NonNullable<Json>
          raw_input?: string | null
          rule_text?: string
          signal?: string
          source?: string
          updated_at?: string
          weight?: number
          workspace_owner_id?: string
        }
        Relationships: []
      }
      task_suggestions: {
        Row: {
          action_type: string
          created_at: string
          decided_at: string | null
          due_at: string | null
          evidence: string | null
          id: string
          lead_id: string | null
          scheduled_item_id: string | null
          source: string
          source_key: string
          status: string
          title: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          created_at?: string
          decided_at?: string | null
          due_at?: string | null
          evidence?: string | null
          id?: string
          lead_id?: string | null
          scheduled_item_id?: string | null
          source?: string
          source_key: string
          status?: string
          title: string
          workspace_owner_id: string
        }
        Update: {
          action_type?: string
          created_at?: string
          decided_at?: string | null
          due_at?: string | null
          evidence?: string | null
          id?: string
          lead_id?: string | null
          scheduled_item_id?: string | null
          source?: string
          source_key?: string
          status?: string
          title?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_suggestions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          id: string
          invited_by: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by: string
          role: Database["public"]["Enums"]["app_role"]
          status?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
        }
        Relationships: []
      }
      telegram_bindings: {
        Row: {
          bound_at: string
          chat_id: string
          created_at: string
          first_name: string | null
          handle: string | null
          id: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bound_at?: string
          chat_id: string
          created_at?: string
          first_name?: string | null
          handle?: string | null
          id?: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          bound_at?: string
          chat_id?: string
          created_at?: string
          first_name?: string | null
          handle?: string | null
          id?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      test_broker_licenses: {
        Row: {
          created_at: string
          license_number: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          license_number: string
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          license_number?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      test_logs: {
        Row: {
          blast_name: string
          created_at: string
          created_by: string | null
          id: string
          message_body: string
          simulated_cost: number
          status: string
          total_recipients: number
        }
        ComputedFields: never
        Insert: {
          blast_name: string
          created_at?: string
          created_by?: string | null
          id?: string
          message_body: string
          simulated_cost?: number
          status?: string
          total_recipients?: number
        }
        Update: {
          blast_name?: string
          created_at?: string
          created_by?: string | null
          id?: string
          message_body?: string
          simulated_cost?: number
          status?: string
          total_recipients?: number
        }
        Relationships: []
      }
      tracking_links: {
        Row: {
          campaign_id: string | null
          click_count: number
          created_at: string
          id: string
          short_code: string
          tag: string | null
          target_url: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          click_count?: number
          created_at?: string
          id?: string
          short_code: string
          tag?: string | null
          target_url: string
        }
        Update: {
          campaign_id?: string | null
          click_count?: number
          created_at?: string
          id?: string
          short_code?: string
          tag?: string | null
          target_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracking_links_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_autopilot_messages: {
        Row: {
          created_at: string
          failure_reason: string | null
          id: string
          lead_id: string | null
          message_body: string
          provider_message_id: string | null
          recipient_name: string | null
          recipient_phone: string
          scheduled_for: string
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failure_reason?: string | null
          id?: string
          lead_id?: string | null
          message_body: string
          provider_message_id?: string | null
          recipient_name?: string | null
          recipient_phone: string
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          failure_reason?: string | null
          id?: string
          lead_id?: string | null
          message_body?: string
          provider_message_id?: string | null
          recipient_name?: string | null
          recipient_phone?: string
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      trial_inbound_replies: {
        Row: {
          ai_responded_at: string | null
          ai_response: string | null
          created_at: string
          id: string
          lead_id: string | null
          message_body: string
          sender_phone: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_responded_at?: string | null
          ai_response?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          message_body: string
          sender_phone: string
          user_id: string
        }
        Update: {
          ai_responded_at?: string | null
          ai_response?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          message_body?: string
          sender_phone?: string
          user_id?: string
        }
        Relationships: []
      }
      trust_scores: {
        Row: {
          components: NonNullable<Json>
          computed_score: number
          conversion_rate: number
          disputes_count: number
          flagged_count: number
          inquiries_converted: number
          inquiries_total: number
          is_verified: boolean
          override_at: string | null
          override_by: string | null
          override_reason: string | null
          override_score: number | null
          score: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          components?: NonNullable<Json>
          computed_score?: number
          conversion_rate?: number
          disputes_count?: number
          flagged_count?: number
          inquiries_converted?: number
          inquiries_total?: number
          is_verified?: boolean
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          override_score?: number | null
          score?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          components?: NonNullable<Json>
          computed_score?: number
          conversion_rate?: number
          disputes_count?: number
          flagged_count?: number
          inquiries_converted?: number
          inquiries_total?: number
          is_verified?: boolean
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          override_score?: number | null
          score?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          created_at: string
          id: string
          metadata: Json | null
          service_type: string
          total_cost: number
          unit_cost: number
          units: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metadata?: Json | null
          service_type: string
          total_cost?: number
          unit_cost?: number
          units?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: Json | null
          service_type?: string
          total_cost?: number
          unit_cost?: number
          units?: number
          user_id?: string
        }
        Relationships: []
      }
      usage_logs: {
        Row: {
          cost: number
          created_at: string
          id: string
          is_demo: boolean
          metadata: NonNullable<Json>
          quantity: number
          service_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost?: number
          created_at?: string
          id?: string
          is_demo?: boolean
          metadata?: NonNullable<Json>
          quantity?: number
          service_type: string
          user_id: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: string
          is_demo?: boolean
          metadata?: NonNullable<Json>
          quantity?: number
          service_type?: string
          user_id?: string
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          brightdata_api_token: string | null
          brightdata_zone: string | null
          created_at: string
          homely_api_key: string | null
          homely_auto_push: boolean
          homely_client_code: string | null
          homely_default_agent: string | null
          homely_provider: string | null
          id: string
          madlan_api_key: string | null
          madlan_username: string | null
          updated_at: string
          user_id: string
          yad2_api_key: string | null
          yad2_username: string | null
        }
        ComputedFields: never
        Insert: {
          brightdata_api_token?: string | null
          brightdata_zone?: string | null
          created_at?: string
          homely_api_key?: string | null
          homely_auto_push?: boolean
          homely_client_code?: string | null
          homely_default_agent?: string | null
          homely_provider?: string | null
          id?: string
          madlan_api_key?: string | null
          madlan_username?: string | null
          updated_at?: string
          user_id: string
          yad2_api_key?: string | null
          yad2_username?: string | null
        }
        Update: {
          brightdata_api_token?: string | null
          brightdata_zone?: string | null
          created_at?: string
          homely_api_key?: string | null
          homely_auto_push?: boolean
          homely_client_code?: string | null
          homely_default_agent?: string | null
          homely_provider?: string | null
          id?: string
          madlan_api_key?: string | null
          madlan_username?: string | null
          updated_at?: string
          user_id?: string
          yad2_api_key?: string | null
          yad2_username?: string | null
        }
        Relationships: []
      }
      user_bans: {
        Row: {
          active: boolean
          banned_by: string | null
          created_at: string
          effects: NonNullable<Json>
          id: string
          lifted_at: string | null
          lifted_by: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          banned_by?: string | null
          created_at?: string
          effects?: NonNullable<Json>
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          reason: string
          user_id: string
        }
        Update: {
          active?: boolean
          banned_by?: string | null
          created_at?: string
          effects?: NonNullable<Json>
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_subscriptions: {
        Row: {
          cold_conversion_rate: number
          cold_list_count: number | null
          created_at: string
          current_period_end: string
          current_period_start: string
          election_type: string
          hot_conversion_rate: number
          hot_list_count: number | null
          id: string
          is_launch_promo: boolean
          mandate_target: number | null
          months_to_election: number | null
          plan_id: string | null
          plan_name: string | null
          started_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cold_conversion_rate?: number
          cold_list_count?: number | null
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          election_type?: string
          hot_conversion_rate?: number
          hot_list_count?: number | null
          id?: string
          is_launch_promo?: boolean
          mandate_target?: number | null
          months_to_election?: number | null
          plan_id?: string | null
          plan_name?: string | null
          started_at?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cold_conversion_rate?: number
          cold_list_count?: number | null
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          election_type?: string
          hot_conversion_rate?: number
          hot_list_count?: number | null
          id?: string
          is_launch_promo?: boolean
          mandate_target?: number | null
          months_to_election?: number | null
          plan_id?: string | null
          plan_name?: string | null
          started_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      visitor_rita_rate_limits: {
        Row: {
          bucket: string
          hits: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          hits?: number
          window_start: string
        }
        Update: {
          bucket?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      visitor_whatsapp_messages: {
        Row: {
          content: string
          created_at: string
          error_code: string | null
          message_id: string
          phone: string
          reply: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          error_code?: string | null
          message_id: string
          phone: string
          reply?: string | null
          state?: string
        }
        Update: {
          content?: string
          created_at?: string
          error_code?: string | null
          message_id?: string
          phone?: string
          reply?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "visitor_whatsapp_messages_phone_fkey"
            columns: ["phone"]
            isOneToOne: false
            referencedRelation: "visitor_whatsapp_sessions"
            referencedColumns: ["phone"]
          },
        ]
      }
      visitor_whatsapp_sessions: {
        Row: {
          created_at: string
          display_name: string | null
          initial_message: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          initial_message: string
          phone: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          initial_message?: string
          phone?: string
        }
        Relationships: []
      }
      voice_agents: {
        Row: {
          availability: string
          created_at: string
          elevenlabs_agent_id: string | null
          elevenlabs_phone_number: string | null
          elevenlabs_voice_id: string | null
          greeting: string | null
          id: string
          language: string
          last_synced_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          availability?: string
          created_at?: string
          elevenlabs_agent_id?: string | null
          elevenlabs_phone_number?: string | null
          elevenlabs_voice_id?: string | null
          greeting?: string | null
          id?: string
          language?: string
          last_synced_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          availability?: string
          created_at?: string
          elevenlabs_agent_id?: string | null
          elevenlabs_phone_number?: string | null
          elevenlabs_voice_id?: string | null
          greeting?: string | null
          id?: string
          language?: string
          last_synced_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      wa_avatar_sync_jobs: {
        Row: {
          created_at: string
          failed: number
          finished_at: string | null
          force_refresh: boolean
          id: string
          last_error: string | null
          scanned: number
          skipped: number
          started_at: string | null
          started_by: string | null
          status: string
          total: number
          updated: number
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failed?: number
          finished_at?: string | null
          force_refresh?: boolean
          id?: string
          last_error?: string | null
          scanned?: number
          skipped?: number
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
          updated?: number
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          failed?: number
          finished_at?: string | null
          force_refresh?: boolean
          id?: string
          last_error?: string | null
          scanned?: number
          skipped?: number
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
          updated?: number
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      wa_group_discoveries: {
        Row: {
          created_at: string
          description: string | null
          found_by: string
          id: string
          invite_code: string
          joined_at: string | null
          keyword_fit: NonNullable<Json>
          keywords: string[]
          member_count: number | null
          opened_at: string | null
          photo_url: string | null
          reason: string | null
          score: number
          search_query: string | null
          source_title: string | null
          source_url: string | null
          status: string
          title: string | null
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          found_by: string
          id?: string
          invite_code: string
          joined_at?: string | null
          keyword_fit?: NonNullable<Json>
          keywords?: string[]
          member_count?: number | null
          opened_at?: string | null
          photo_url?: string | null
          reason?: string | null
          score?: number
          search_query?: string | null
          source_title?: string | null
          source_url?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          found_by?: string
          id?: string
          invite_code?: string
          joined_at?: string | null
          keyword_fit?: NonNullable<Json>
          keywords?: string[]
          member_count?: number | null
          opened_at?: string | null
          photo_url?: string | null
          reason?: string | null
          score?: number
          search_query?: string | null
          source_title?: string | null
          source_url?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      wa_group_discovery_log: {
        Row: {
          created_at: string
          detail: NonNullable<Json>
          id: number
          kind: string
          user_id: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind: string
          user_id: string
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: number
          kind?: string
          user_id?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      wa_group_monitor_findings: {
        Row: {
          autopilot_consent_at: string | null
          autopilot_consent_by: string | null
          content: string
          created_at: string
          draft_message: string | null
          draft_version: number
          group_id: string
          group_name: string | null
          id: string
          instance_id: string
          last_error: string | null
          matched_keywords: string[]
          message_at: string | null
          message_id: string
          mode: string
          rule_ids: string[]
          sender_chat_id: string | null
          sender_name: string | null
          sent_at: string | null
          sent_by: string | null
          sent_message_id: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          autopilot_consent_at?: string | null
          autopilot_consent_by?: string | null
          content: string
          created_at?: string
          draft_message?: string | null
          draft_version?: number
          group_id: string
          group_name?: string | null
          id?: string
          instance_id?: string
          last_error?: string | null
          matched_keywords?: string[]
          message_at?: string | null
          message_id: string
          mode?: string
          rule_ids?: string[]
          sender_chat_id?: string | null
          sender_name?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_message_id?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          autopilot_consent_at?: string | null
          autopilot_consent_by?: string | null
          content?: string
          created_at?: string
          draft_message?: string | null
          draft_version?: number
          group_id?: string
          group_name?: string | null
          id?: string
          instance_id?: string
          last_error?: string | null
          matched_keywords?: string[]
          message_at?: string | null
          message_id?: string
          mode?: string
          rule_ids?: string[]
          sender_chat_id?: string | null
          sender_name?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_message_id?: string | null
          status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      wa_group_monitor_rules: {
        Row: {
          ai_terms: NonNullable<Json>
          created_at: string
          created_by: string | null
          enabled: boolean
          event_activation_at: string | null
          group_ids: string[]
          id: string
          instance_id: string
          keywords: string[]
          last_found_count: number
          last_run_at: string | null
          last_run_error: string | null
          name: string
          scan_days: number
          treatment: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          ai_terms?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          event_activation_at?: string | null
          group_ids?: string[]
          id?: string
          instance_id?: string
          keywords?: string[]
          last_found_count?: number
          last_run_at?: string | null
          last_run_error?: string | null
          name: string
          scan_days?: number
          treatment?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          ai_terms?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          event_activation_at?: string | null
          group_ids?: string[]
          id?: string
          instance_id?: string
          keywords?: string[]
          last_found_count?: number
          last_run_at?: string | null
          last_run_error?: string | null
          name?: string
          scan_days?: number
          treatment?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      wa_message_templates: {
        Row: {
          body_text: string
          category: string | null
          created_at: string
          has_header_variable: boolean
          id: string
          language: string
          name: string
          owner_user_id: string
          status: string
          synced_at: string
          variable_count: number
        }
        ComputedFields: never
        Insert: {
          body_text?: string
          category?: string | null
          created_at?: string
          has_header_variable?: boolean
          id?: string
          language: string
          name: string
          owner_user_id: string
          status?: string
          synced_at?: string
          variable_count?: number
        }
        Update: {
          body_text?: string
          category?: string | null
          created_at?: string
          has_header_variable?: boolean
          id?: string
          language?: string
          name?: string
          owner_user_id?: string
          status?: string
          synced_at?: string
          variable_count?: number
        }
        Relationships: []
      }
      wa_monitor_conversation_turns: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          external_id: string
          id: string
          provider_id: string | null
          reply: string | null
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          external_id: string
          id?: string
          provider_id?: string | null
          reply?: string | null
          status?: string
          workspace_owner_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          external_id?: string
          id?: string
          provider_id?: string | null
          reply?: string | null
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_monitor_conversation_turns_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "wa_monitor_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_monitor_conversations: {
        Row: {
          closed_at: string | null
          consent_at: string
          consent_by: string
          created_at: string
          finding_id: string
          id: string
          instance_id: string
          last_error: string | null
          mode: string
          sender_chat_id: string
          status: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          consent_at?: string
          consent_by: string
          created_at?: string
          finding_id: string
          id?: string
          instance_id: string
          last_error?: string | null
          mode?: string
          sender_chat_id: string
          status?: string
          workspace_owner_id: string
        }
        Update: {
          closed_at?: string | null
          consent_at?: string
          consent_by?: string
          created_at?: string
          finding_id?: string
          id?: string
          instance_id?: string
          last_error?: string | null
          mode?: string
          sender_chat_id?: string
          status?: string
          workspace_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_monitor_conversations_finding_id_fkey"
            columns: ["finding_id"]
            isOneToOne: false
            referencedRelation: "wa_group_monitor_findings"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_providers: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          is_official: boolean
          provider_name: string
          tenant_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          is_official?: boolean
          provider_name: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          is_official?: boolean
          provider_name?: string
          tenant_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      wallet_auto_topup: {
        Row: {
          amount_ils: number
          consent_at: string | null
          enabled: boolean
          last_attempt_at: string | null
          last_status: string | null
          threshold_ils: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ils?: number
          consent_at?: string | null
          enabled?: boolean
          last_attempt_at?: string | null
          last_status?: string | null
          threshold_ils?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_ils?: number
          consent_at?: string | null
          enabled?: boolean
          last_attempt_at?: string | null
          last_status?: string | null
          threshold_ils?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      webtiv_sync_state: {
        Row: {
          buyers_guid: string | null
          created_at: string
          enabled: boolean
          last_error: string | null
          last_run_at: string | null
          last_status: string | null
          last_summary: NonNullable<Json>
          sellers_guid: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          buyers_guid?: string | null
          created_at?: string
          enabled?: boolean
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_summary?: NonNullable<Json>
          sellers_guid?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          buyers_guid?: string | null
          created_at?: string
          enabled?: boolean
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_summary?: NonNullable<Json>
          sellers_guid?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      webtiv_synced_records: {
        Row: {
          email: string | null
          homely_serial: string | null
          homely_status: string | null
          id: string
          phone: string | null
          raw: NonNullable<Json>
          serial: string
          source: string
          synced_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          homely_serial?: string | null
          homely_status?: string | null
          id?: string
          phone?: string | null
          raw?: NonNullable<Json>
          serial: string
          source: string
          synced_at?: string
          user_id: string
        }
        Update: {
          email?: string | null
          homely_serial?: string | null
          homely_status?: string | null
          id?: string
          phone?: string | null
          raw?: NonNullable<Json>
          serial?: string
          source?: string
          synced_at?: string
          user_id?: string
        }
        Relationships: []
      }
      welcome_whatsapp_sends: {
        Row: {
          created_at: string
          error: string | null
          message_id: string | null
          status: string
          user_id: string
          via: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          message_id?: string | null
          status: string
          user_id: string
          via?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          message_id?: string | null
          status?: string
          user_id?: string
          via?: string | null
        }
        Relationships: []
      }
      welcome_whatsapp_settings: {
        Row: {
          delay_minutes: number
          enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
          via: string
        }
        ComputedFields: never
        Insert: {
          delay_minutes?: number
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          via?: string
        }
        Update: {
          delay_minutes?: number
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          via?: string
        }
        Relationships: []
      }
      whatsapp_login_otps: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          delivery_channel: string
          expires_at: string
          id: string
          phone_number: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          delivery_channel?: string
          expires_at: string
          id?: string
          phone_number: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          delivery_channel?: string
          expires_at?: string
          id?: string
          phone_number?: string
        }
        Relationships: []
      }
      white_label_settings: {
        Row: {
          agency_description: string | null
          agency_name: string | null
          brokerage_license: string | null
          brokerage_name: string | null
          created_at: string
          hide_kalpiz_branding: boolean
          id: string
          landscape_logo_url: string | null
          logo_url: string | null
          office_address: string | null
          office_city: string | null
          office_phone: string | null
          primary_color: string | null
          primary_foreground_color: string | null
          public_email: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_description?: string | null
          agency_name?: string | null
          brokerage_license?: string | null
          brokerage_name?: string | null
          created_at?: string
          hide_kalpiz_branding?: boolean
          id?: string
          landscape_logo_url?: string | null
          logo_url?: string | null
          office_address?: string | null
          office_city?: string | null
          office_phone?: string | null
          primary_color?: string | null
          primary_foreground_color?: string | null
          public_email?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agency_description?: string | null
          agency_name?: string | null
          brokerage_license?: string | null
          brokerage_name?: string | null
          created_at?: string
          hide_kalpiz_branding?: boolean
          id?: string
          landscape_logo_url?: string | null
          logo_url?: string | null
          office_address?: string | null
          office_city?: string | null
          office_phone?: string | null
          primary_color?: string | null
          primary_foreground_color?: string | null
          public_email?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workspace_lead_screening: {
        Row: {
          form_fields: NonNullable<Json>
          questions: NonNullable<Json>
          questions_phone: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          form_fields?: NonNullable<Json>
          questions?: NonNullable<Json>
          questions_phone?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workspace_owner_id: string
        }
        Update: {
          form_fields?: NonNullable<Json>
          questions?: NonNullable<Json>
          questions_phone?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      workspace_memberships: {
        Row: {
          account_type: string | null
          created_at: string
          id: string
          last_accessed_at: string | null
          role: string
          updated_at: string
          user_id: string
          workspace_logo_url: string | null
          workspace_name: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          account_type?: string | null
          created_at?: string
          id?: string
          last_accessed_at?: string | null
          role?: string
          updated_at?: string
          user_id: string
          workspace_logo_url?: string | null
          workspace_name?: string | null
          workspace_owner_id: string
        }
        Update: {
          account_type?: string | null
          created_at?: string
          id?: string
          last_accessed_at?: string | null
          role?: string
          updated_at?: string
          user_id?: string
          workspace_logo_url?: string | null
          workspace_name?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      workspace_sms_settings: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          password: string | null
          provider: string
          sender_id: string | null
          token: string | null
          updated_at: string
          username: string | null
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          password?: string | null
          provider?: string
          sender_id?: string | null
          token?: string | null
          updated_at?: string
          username?: string | null
          workspace_owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          password?: string | null
          provider?: string
          sender_id?: string | null
          token?: string | null
          updated_at?: string
          username?: string | null
          workspace_owner_id?: string
        }
        Relationships: []
      }
      workspace_whatsapp_settings: {
        Row: {
          connection_type: string
          created_at: string
          default_sender: string | null
          green_api_instance_id: string | null
          green_api_token: string | null
          id: string
          last_checked_at: string | null
          personal_provision_claim: string | null
          personal_provision_until: string | null
          qr_phone: string | null
          qr_status: string
          updated_at: string
          workspace_owner_id: string
        }
        ComputedFields: never
        Insert: {
          connection_type?: string
          created_at?: string
          default_sender?: string | null
          green_api_instance_id?: string | null
          green_api_token?: string | null
          id?: string
          last_checked_at?: string | null
          personal_provision_claim?: string | null
          personal_provision_until?: string | null
          qr_phone?: string | null
          qr_status?: string
          updated_at?: string
          workspace_owner_id: string
        }
        Update: {
          connection_type?: string
          created_at?: string
          default_sender?: string | null
          green_api_instance_id?: string | null
          green_api_token?: string | null
          id?: string
          last_checked_at?: string | null
          personal_provision_claim?: string | null
          personal_provision_until?: string | null
          qr_phone?: string | null
          qr_status?: string
          updated_at?: string
          workspace_owner_id?: string
        }
        Relationships: []
      }
      yad2_item_cache: {
        Row: {
          claim_token: string | null
          created_at: string
          fetched_at: string | null
          item_id: string
          last_attempt_at: string | null
          payload: Json | null
          source_url: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claim_token?: string | null
          created_at?: string
          fetched_at?: string | null
          item_id: string
          last_attempt_at?: string | null
          payload?: Json | null
          source_url: string
          updated_at?: string
        }
        Update: {
          claim_token?: string | null
          created_at?: string
          fetched_at?: string | null
          item_id?: string
          last_attempt_at?: string | null
          payload?: Json | null
          source_url?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      usage_monthly_summary: {
        Row: {
          event_count: number | null
          is_demo: boolean | null
          month: string | null
          service_type: string | null
          total_cost: number | null
          total_quantity: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accept_affiliate_terms: { Args: { _version: string }; Returns: Json }
      accept_invited_broker_demo: {
        Args: {
          _broker: string
          _message: string
          _phone: string
          _reply_to: string
          _text: string
        }
        Returns: boolean
      }
      accept_terms: { Args: { _version: string }; Returns: Json }
      account_owned_files: {
        Args: { _uid: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      acknowledge_chat_messages: {
        Args: { _ids: string[]; _kind: string; _read?: boolean }
        Returns: undefined
      }
      acquire_scheduler_lock: {
        Args: { _job: string; _lease_seconds?: number; _worker?: string }
        Returns: boolean
      }
      activate_broker_outreach_login: {
        Args: { _broker: string }
        Returns: Json
      }
      activate_invited_broker: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      activate_partner_mode: { Args: Record<PropertyKey, never>; Returns: Json }
      add_business_days: {
        Args: { _days: number; _from: string }
        Returns: string
      }
      add_card_note: {
        Args: { _lead: string; _note: string; _user: string }
        Returns: boolean
      }
      add_credit: {
        Args: {
          _amount: number
          _note?: string
          _reference_id?: string
          _type: string
          _user_id: string
        }
        Returns: number
      }
      add_listing_to_distribution_funnel: {
        Args: { _listing: string }
        Returns: Json
      }
      admin_adjust_credit: {
        Args: { _amount: number; _reason?: string; _user_id: string }
        Returns: number
      }
      admin_assign_marketing_company: {
        Args: { _company: string; _id: string; _kind: string }
        Returns: undefined
      }
      admin_auto_reminder_due: {
        Args: Record<PropertyKey, never>
        Returns: {
          due_at: string
          user_id: string
        }[]
      }
      admin_broker_contact_enrichment: {
        Args: { owner_ids: string[] }
        Returns: {
          apartments: number
          approved_license: string
          developer: Json
          drafts: number
          is_developer: boolean
          no_match_licenses: string[]
          office: Json
          profile: Json
          projects: number
          user_id: string
          verification: Json
          whatsapp: Json
        }[]
      }
      admin_broker_onboarding_statuses: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_bulk_lead_mode:
        | {
            Args: { _mode: string; _names: string[]; _phones: string[] }
            Returns: {
              lead_id: string
            }[]
          }
        | {
            Args: {
              _identity: string
              _mode: string
              _names: string[]
              _phones: string[]
              _settings_owner: string
            }
            Returns: {
              lead_id: string
            }[]
          }
      admin_classify_verified_broker_genders: {
        Args: { _process?: boolean }
        Returns: Json
      }
      admin_invite_delivery: {
        Args: Record<PropertyKey, never>
        Returns: {
          error: Json
          status: string
          status_at: string
          user_id: string
        }[]
      }
      admin_leads_by_digits: {
        Args: { _digits: string[] }
        Returns: {
          ai_autopilot: boolean
          full_name: string
          gender: string
          id: string
          phone_number: string
          rita_mode: string
        }[]
      }
      admin_lift_contact_suppression: {
        Args: { _confirmation: string; _user: string }
        Returns: number
      }
      admin_link_referral: {
        Args: { _referred: string; _referrer: string }
        Returns: Json
      }
      admin_marketing_contacts: {
        Args: { _owners: string[] }
        Returns: {
          company_id: string
          company_name: string
          contact_gender: string
          contact_name: string
          contact_phone: string
          owner_id: string
        }[]
      }
      admin_marketing_overview: { Args: { _owner: string }; Returns: Json }
      admin_marketing_summaries: {
        Args: { _owners: string[] }
        Returns: {
          marketing_company_name: string
          owner_id: string
        }[]
      }
      admin_onboarding_recipient_silent: {
        Args: { _phone: string }
        Returns: boolean
      }
      admin_purge_user_data: { Args: { _uid: string }; Returns: number }
      admin_remove_broker_license: { Args: { _user_id: string }; Returns: Json }
      admin_rotate_first_two_photos: {
        Args: {
          _building_id?: string
          _listing_id?: string
          _project_id?: string
          _scope: string
          _unit_id?: string
          _workspace_owner_id?: string
        }
        Returns: Json
      }
      admin_rotate_project_photos: {
        Args: { _project_id: string }
        Returns: Json
      }
      admin_set_developer_contact: {
        Args: { _gender: string; _name: string; _owner: string; _phone: string }
        Returns: undefined
      }
      admin_submit_broker_license: {
        Args: { _certificate_path: string; _license: string; _user_id: string }
        Returns: Json
      }
      admin_unlink_referral: { Args: { _referred: string }; Returns: Json }
      advance_listing_stage: {
        Args: { _listing: string; _stage: string }
        Returns: undefined
      }
      affiliate_can_access_lead: {
        Args: { _lead_id: string }
        Returns: boolean
      }
      affiliate_tier3_eligible: { Args: { _user_id: string }; Returns: boolean }
      appeal_lead_dispute: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      apply_dispute_refund: {
        Args: {
          _d: Omit<
            Database["public"]["Tables"]["lead_disputes"]["Row"],
            Database["public"]["Tables"]["lead_disputes"]["ComputedFields"]
          >
        }
        Returns: number
      }
      apply_lead_history_enrichment: {
        Args: { _candidates: Json; _lead_id: string }
        Returns: Json
      }
      apply_listing_contact_automation: {
        Args: {
          _button: string
          _lead: string
          _listing: string
          _owner: string
        }
        Returns: boolean
      }
      approve_invite_verified_deal: {
        Args: { _source_id: string; _source_type: string; _user_id: string }
        Returns: string
      }
      approve_lead_whatsapp_scan_task: {
        Args: { _scan_id: string; _task_id: string }
        Returns: Json
      }
      approve_signed_document: {
        Args: { _id: string; _note?: string }
        Returns: Json
      }
      arm_broker_link_nudge_call: {
        Args: { _broker: string }
        Returns: boolean
      }
      arm_rita_broker_demo: { Args: { _broker: string }; Returns: boolean }
      attribute_whatsapp_referral: {
        Args: { _name?: string; _phone: string; _ref: string }
        Returns: Json
      }
      audit_broker_whatsapp_contacts: {
        Args: Record<PropertyKey, never>
        Returns: {
          broker_id: string
          discovered_at: string
          dup_count: number
          full_name: string
          name_ok: boolean
          phone_ok: boolean
          reply_phone: string
          reply_text: string
          source: string
          verdict: string
          whatsapp_phone: string
        }[]
      }
      backfill_broker_wa_scanner_needs_manual: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ban_user: { Args: { _reason: string; _user: string }; Returns: Json }
      begin_personal_wa_trial: {
        Args: { _owner: string; _phone: string }
        Returns: boolean
      }
      begin_social_draft: {
        Args: {
          _confirm?: boolean
          _platform: string
          _request: string
          _target: string
        }
        Returns: Json
      }
      block_card_contact: {
        Args: { _lead: string; _reason: string; _user: string }
        Returns: number
      }
      broker_contact_discovery_preflight: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      broker_conversation_followup_candidates: {
        Args: { _limit?: number }
        Returns: {
          broker_id: string
          last_user_text: string
          phone: string
        }[]
      }
      broker_gender_dictionary: { Args: { _full: string }; Returns: string }
      broker_gender_name_key: { Args: { _full: string }; Returns: string }
      broker_license_approved_for: {
        Args: { _number: string; _uid: string }
        Returns: boolean
      }
      broker_name_is_placeholder: {
        Args: { _name: string; _office: string }
        Returns: boolean
      }
      broker_name_tokens: { Args: { _n: string }; Returns: string[] }
      broker_nonresponse_job_eligible: {
        Args: { _key: string }
        Returns: boolean
      }
      broker_nudge_call_time: { Args: { _from: string }; Returns: string }
      broker_onboarding_status: { Args: { _broker: string }; Returns: Json }
      broker_wa_apply_yad2_number: {
        Args: {
          _actor: string
          _broker: string
          _job: string
          _owner: string
          _phone: string
          _source: string
        }
        Returns: boolean
      }
      broker_wa_auto_recheck: {
        Args: { _actor: string; _broker: string; _message: string }
        Returns: Json
      }
      bulk_update_leads: {
        Args: {
          lead_ids: string[]
          new_interest_tag?: string
          new_status?: string
        }
        Returns: number
      }
      campaign_delete_same_post: {
        Args: {
          a: Omit<
            Database["public"]["Tables"]["campaign_logs"]["Row"],
            Database["public"]["Tables"]["campaign_logs"]["ComputedFields"]
          >
          b: Omit<
            Database["public"]["Tables"]["campaign_logs"]["Row"],
            Database["public"]["Tables"]["campaign_logs"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      can_access_campaign_log_owner: {
        Args: { _row_user: string }
        Returns: boolean
      }
      can_access_lead_in_current_workspace: {
        Args: { _assigned_to: string; _lead_id: string }
        Returns: boolean
      }
      can_access_workspace_owner: { Args: { _owner: string }; Returns: boolean }
      can_close_deal: { Args: { _user_id: string }; Returns: boolean }
      can_delete_leads: { Args: { _user_id: string }; Returns: boolean }
      can_manage_data: { Args: { _user_id: string }; Returns: boolean }
      can_send_community_group: {
        Args: { _group: string; _user: string }
        Returns: boolean
      }
      can_use_closing_room: { Args: { _user_id: string }; Returns: boolean }
      can_view_closing_prices: {
        Args: { _workspace_owner_id?: string }
        Returns: boolean
      }
      cancel_broker_registry_batch: {
        Args: { _actor: string; _id: string }
        Returns: undefined
      }
      cancel_broker_whatsapp_batch: {
        Args: { _creator: string; _id: string }
        Returns: number
      }
      cancel_future_listing_posts: {
        Args: { _listing_id: string }
        Returns: number
      }
      cancel_my_subscription: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cancel_personal_wa_additional_billing: {
        Args: { _account: string; _owner: string }
        Returns: boolean
      }
      cancel_rita_broker_demo: { Args: { _broker: string }; Returns: boolean }
      card_can_manage: {
        Args: { _lead: string; _user: string }
        Returns: boolean
      }
      charge_action: {
        Args: {
          _action: string
          _quantity?: number
          _reference_id?: string
          _user_id: string
        }
        Returns: number
      }
      charge_lead_commission: {
        Args: {
          _affiliate_id?: string
          _listing_id: string
          _reference_id?: string
          _tier: number
        }
        Returns: Json
      }
      charge_rita_voice_call: {
        Args: { _context_id: string; _seconds: number }
        Returns: number
      }
      chat_receipt_states: {
        Args: { _ids: string[]; _kind: string }
        Returns: {
          delivery_status: string
          message_id: string
          viewer_read: boolean
        }[]
      }
      claim_admin_email_reinvitation: {
        Args: { _actor: string; _broker: string; _request: string }
        Returns: boolean
      }
      claim_autopilot_jobs: {
        Args: { p_limit?: number; p_worker?: string }
        Returns: {
          attempts: number
          campaign_id: string | null
          created_at: string
          id: string
          last_error: string | null
          lead_id: string
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          message_content: string
          message_id: string | null
          scheduled_at: string
          sent_at: string | null
          status: string
          template_id: string | null
          template_language: string | null
          template_variables: NonNullable<Json>
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "autopilot_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_import_step: {
        Args: { _id: string }
        Returns: {
          brokers_done: number
          checkpoint: NonNullable<Json>
          created_at: string
          created_by: string
          developers_done: number
          error: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          listings_done: number
          max_listings: number
          min_listings: number
          projects_done: number
          repeat_enabled: boolean
          repeat_parent_id: string | null
          repeat_seed: Json | null
          skipped: number
          stage: string
          status: string
          step_average_ms: number | null
          step_started_at: string
          target_brokers: number
          units_done: number
          updated_at: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_import_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_invite_queue: {
        Args: { _channel: string; _limit: number; _timed_only?: boolean }
        Returns: {
          broker_id: string
          created_by: string
          id: string
        }[]
      }
      claim_broker_outreach_recovery_jobs: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          context_id: string | null
          created_at: string
          due_at: string
          invitation_at: string | null
          job_key: string
          kind: string
          last_error: string | null
          phone: string | null
          provider_message_id: string | null
          response_received_at: string | null
          sender_owner_id: string | null
          source_message_id: string | null
          status: string
          updated_at: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_outreach_recovery_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_registry_batch: {
        Args: { _id: string }
        Returns: {
          created_at: string
          created_by: string
          id: string
          lease_token: string | null
          lease_until: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_registry_batches"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_scanner_reconnect: {
        Args: { _manual?: boolean }
        Returns: {
          budget_day: string | null
          config_checked_at: string | null
          connected: boolean
          daily_cap: number
          day_attempts: number
          enabled: boolean
          end_hour: number
          error_threshold: number
          id: boolean
          instance_id: string | null
          jitter_max_seconds: number
          jitter_min_seconds: number
          max_outstanding: number
          next_send_at: string | null
          pause_reason: string | null
          paused: boolean
          reconnect_after: string | null
          reconnect_lease_until: string | null
          reconnect_token: string | null
          scanner_phone: string | null
          send_errors: number
          start_hour: number
          updated_at: string
          updated_by: string | null
          webhook_errors: number
          webhook_ready: boolean
          webhook_seen_at: string | null
          worker_rejected_at: string | null
          worker_seen_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_wa_scanner_settings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_wa_auto_resends: {
        Args: { _limit?: number }
        Returns: {
          auto_actor: string
          broker_id: string
          id: string
        }[]
      }
      claim_broker_wa_scanner_source: {
        Args: Record<PropertyKey, never>
        Returns: {
          batch_id: string | null
          broker_id: string
          completed_at: string | null
          consent_at: string
          created_at: string
          created_by: string
          id: string
          instance_id: string | null
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          next_source_at: string
          prefilled_message: string | null
          provider_message_id: string | null
          provider_status: number | null
          queue_priority: number
          reply_deadline: string | null
          scanner_phone: string | null
          send_reserved_at: string | null
          send_token: string | null
          source_attempts: number
          source_url: string
          status: string
          target_phone: string | null
          updated_at: string
          verify_only: boolean
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_wa_scanner_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_whatsapp_avatar: {
        Args: { _broker?: string }
        Returns: {
          attempts: number
          broker_id: string
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          status: string
          updated_at: string
          whatsapp_phone: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_whatsapp_avatar_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_broker_whatsapp_job: {
        Args: { _worker: string }
        Returns: {
          attempts: number
          batch_id: string | null
          broker_id: string
          consent_at: string | null
          created_at: string
          created_by: string
          discovered_phone: string | null
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          message_id: string | null
          next_attempt_at: string
          outreach: boolean
          source_url: string
          status: string
          updated_at: string
          worker_id: string | null
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_whatsapp_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_buyer_search: {
        Args: { _id: string }
        Returns: {
          buyer_name: string
          created_at: string
          criteria: NonNullable<Json>
          error: string | null
          id: string
          lead_id: string
          lease_until: string | null
          matched_count: number
          matches: NonNullable<Json>
          scanned_count: number
          sources: NonNullable<Json>
          status: string
          step: string
          updated_at: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "buyer_search_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_daily_buyer_scans: {
        Args: { _limit?: number }
        Returns: {
          kind: string
          lead_id: string
          workspace_owner_id: string
        }[]
      }
      claim_developer_import_identity: {
        Args: { _key: string; _token: string }
        Returns: Json
      }
      claim_developer_import_page: {
        Args: { _job: string }
        Returns: {
          attempts: number
          created_at: string
          error: string | null
          fetch_required: boolean
          id: string
          job_id: string
          kind: string
          lease_token: string | null
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          status: string
          updated_at: string
          url: string
        }[]
        SetofOptions: {
          from: "*"
          to: "developer_import_pages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_external_import_job: {
        Args: { _worker: string }
        Returns: {
          brokers_done: number
          checkpoint: NonNullable<Json>
          created_at: string
          created_by: string
          developers_done: number
          error: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          listings_done: number
          max_listings: number
          min_listings: number
          projects_done: number
          repeat_enabled: boolean
          repeat_parent_id: string | null
          repeat_seed: Json | null
          skipped: number
          stage: string
          status: string
          step_average_ms: number | null
          step_started_at: string
          target_brokers: number
          units_done: number
          updated_at: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_import_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_fb_group_post_slot: {
        Args: { _group: string; _limit: number; _owner: string }
        Returns: boolean
      }
      claim_import_balance_alert: {
        Args: { _job: string; _recipient: string }
        Returns: boolean
      }
      claim_import_invitation_followup: {
        Args: { _user: string }
        Returns: Json
      }
      claim_link_click: { Args: { _click: string }; Returns: undefined }
      claim_market_scrape_slot: { Args: { _source?: string }; Returns: Json }
      claim_monthly_free_credits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      claim_payment_sms: { Args: { _order_id: string }; Returns: boolean }
      claim_personal_wa_additional_provision: {
        Args: { _account: string; _owner: string }
        Returns: string
      }
      claim_personal_wa_batch_job: {
        Args: { _batch: string; _instance: string; _owner: string }
        Returns: Json
      }
      claim_personal_wa_contact_sync: {
        Args: { _instance: string; _owner: string; _token: string }
        Returns: {
          attempts: number
          completed_at: string | null
          cursor: number
          instance_id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          phase: string
          rows: NonNullable<Json>
          updated_at: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "personal_wa_contact_sync"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_personal_wa_job: { Args: { _instance: string }; Returns: Json }
      claim_personal_wa_provision: { Args: { _owner: string }; Returns: string }
      claim_personal_wa_trial_cleanup: {
        Args: Record<PropertyKey, never>
        Returns: {
          activated_at: string | null
          admin_notified_at: string | null
          admin_notify_attempt_at: string | null
          admin_notify_error: string | null
          cleanup_error: string | null
          cleanup_lease_until: string | null
          expires_at: string
          instance_id: string | null
          messages_used: number
          next_cleanup_at: string
          phone: string
          provider_deleted_at: string | null
          provision_lease_until: string | null
          started_at: string
          status: string
          user_id: string
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "personal_whatsapp_trials"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_personal_wa_trial_provision: {
        Args: { _owner: string }
        Returns: boolean
      }
      claim_published_post_footer: {
        Args: { _publication_key: string; _workspace: string }
        Returns: number
      }
      claim_rita_broker_demo: { Args: { _broker: string }; Returns: Json }
      claim_rita_callbacks: {
        Args: { _limit?: number }
        Returns: {
          callback_id: string
          first_name: string
          message: string
          phone: string
          user_id: string
          window_open: boolean
        }[]
      }
      claim_rita_ordered_send: {
        Args: { _flow: string; _owner?: string; _phone: string; _step: string }
        Returns: Json
      }
      claim_rita_stall_followups: {
        Args: { _limit?: number }
        Returns: {
          attempt: number
          first_name: string
          followup_id: string
          gender: string
          has_listings: boolean
          has_whatsapp: boolean
          last_user_text: string
          logged_in: boolean
          phone: string
          user_id: string
          window_open: boolean
        }[]
      }
      claim_scraping_response: {
        Args: { _key: string; _ttl_seconds: number }
        Returns: Json
      }
      claim_task_whatsapp_reminder: {
        Args: { _task: string; _worker: string }
        Returns: Json
      }
      claim_visitor_whatsapp_message: {
        Args: {
          _introduction: boolean
          _message_id: string
          _name: string
          _phone: string
          _text: string
        }
        Returns: string
      }
      claim_whatsapp_login_attempt: {
        Args: { _id: string; _max: number }
        Returns: number
      }
      claim_yad2_item_import: {
        Args: { _item: string; _url: string }
        Returns: Json
      }
      cleanup_expired_email_login_otps: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_expired_whatsapp_login_otps: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      clear_lead_personal_data: { Args: { _lead_id: string }; Returns: Json }
      community_chat_contacts: {
        Args: { _search?: string }
        Returns: {
          avatar_url: string
          full_name: string
          id: string
        }[]
      }
      community_chat_threads: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          content: string
          created_at: string
          full_name: string
          last_sender_id: string
          peer_id: string
        }[]
      }
      community_directory: {
        Args: { _category?: string; _search?: string }
        Returns: {
          avatar_url: string
          category: string
          full_name: string
          id: string
          office_logo_url: string
          office_name: string
        }[]
      }
      community_group_roster: {
        Args: { _group: string }
        Returns: {
          avatar_url: string
          full_name: string
          user_id: string
        }[]
      }
      community_is_blocked: {
        Args: { _recipient: string; _sender: string }
        Returns: boolean
      }
      community_joined_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          description: string
          id: string
          kind: string
          name: string
          owner_id: string
          unread_count: number
        }[]
      }
      community_office_details: {
        Args: { _user: string }
        Returns: {
          address: string
          city: string
          description: string
          logo_url: string
          office_name: string
        }[]
      }
      community_office_members: {
        Args: { _user: string }
        Returns: {
          avatar_url: string
          category: string
          full_name: string
          id: string
          license_number: string
          office_name: string
        }[]
      }
      community_office_roster_size: { Args: { _user: string }; Returns: number }
      community_profile_cards: {
        Args: { _ids: string[] }
        Returns: {
          category: string
          full_name: string
          id: string
          license_number: string
          logo_url: string
          office_name: string
        }[]
      }
      community_profile_genders: {
        Args: { _ids: string[] }
        Returns: {
          gender: string
          id: string
        }[]
      }
      community_profile_listings: {
        Args: { _user: string }
        Returns: {
          address: string
          asking_price: number
          city: string
          deal_type: string
          id: string
          image_url: string
          property_title: string
        }[]
      }
      community_profile_page: {
        Args: { _user: string }
        Returns: {
          avatar_url: string
          bio: string
          category: string
          city: string
          full_name: string
          id: string
          license_number: string
          logo_url: string
          office_name: string
          service_areas: string[]
        }[]
      }
      community_public_projects: {
        Args: { _user: string }
        Returns: {
          address: string
          available_units: number
          city: string
          delivery_date: string
          description: string
          id: string
          image_url: string
          name: string
          price_from: number
          timeline: Json
        }[]
      }
      complete_admin_broker_first_login: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      complete_broker_wa_scanner_reply: {
        Args: { _event: string; _job: string; _phone: string; _reason: string }
        Returns: Json
      }
      complete_grow_payment: {
        Args: {
          _amount_ils: number
          _environment: string
          _order_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      complete_grow_renewal: {
        Args: {
          _amount_ils: number
          _environment: string
          _order_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      complete_marketing_company_signup: {
        Args: { _details: Json }
        Returns: Json
      }
      complete_official_license_verification: {
        Args: { _number: string; _uid: string }
        Returns: undefined
      }
      complete_signup_profile: { Args: { _full_name: string }; Returns: Json }
      complete_sms_signup: {
        Args: {
          _first_name: string
          _gender: string
          _last_name: string
          _phone: string
        }
        Returns: Json
      }
      complete_sms_signup_details: {
        Args: { _details: Json; _type: string }
        Returns: Json
      }
      compute_closing_split: {
        Args: { _submission_id: string }
        Returns: undefined
      }
      compute_trust_score: { Args: { _user_id: string }; Returns: Json }
      configure_broker_outreach: {
        Args: {
          _broker: string
          _call_consent: boolean
          _enabled: boolean
          _message_consent: boolean
          _note: string
        }
        Returns: undefined
      }
      confirm_listing_availability: {
        Args: { _available?: boolean; _listing: string }
        Returns: Json
      }
      consume_visitor_rita_quota: {
        Args: { p_client: string }
        Returns: boolean
      }
      contact_phone_key: { Args: { _phone: string }; Returns: string }
      contact_send_blocked: {
        Args: { _allow_reply?: boolean; _phone: string; _user?: string }
        Returns: boolean
      }
      continue_group_post_jobs: {
        Args: {
          _job_ids: string[]
          _resubmit?: boolean
          _workspace_owner_id: string
        }
        Returns: {
          activity_type: string
          attempts: number
          claim_expires_at: string | null
          claimed_by: string | null
          cloud_attempts: number
          comments_count: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          last_error: string | null
          last_synced_at: string | null
          likes_count: number
          owner_notified_at: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          publication_status: string
          runner: string
          runner_note: string | null
          scheduled_for: string
          shares_count: number
          status: string
          target_label: string | null
          target_ref: string | null
          updated_at: string
          variation_index: number | null
          variations: NonNullable<Json>
          wa_instance_id: string | null
          wa_risk_acknowledged_at: string | null
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_activity_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      control_blocked_import_job: {
        Args: { _action: string; _id: string }
        Returns: undefined
      }
      control_broker_import_job: {
        Args: { _action: string; _id: string }
        Returns: undefined
      }
      control_monitoring_activity: {
        Args: { _confirmed?: boolean; _paused: boolean; _ws: string }
        Returns: boolean
      }
      create_community_channel: {
        Args: {
          _description: string
          _kind: string
          _members: string[]
          _name: string
        }
        Returns: string
      }
      create_community_chat_group: {
        Args: { _members: string[]; _name: string }
        Returns: string
      }
      create_my_short_link: {
        Args: { _source?: string; _target: string }
        Returns: string
      }
      create_short_link: {
        Args: {
          _lead_id?: string
          _source: string
          _target: string
          _user_id?: string
        }
        Returns: string
      }
      credits_to_ils: { Args: { _credits: number }; Returns: number }
      crm_import_merge: { Args: Record<PropertyKey, never>; Returns: string }
      crm_safe_int: { Args: { _t: string }; Returns: number }
      crm_safe_numeric: { Args: { _t: string }; Returns: number }
      current_workspace_owner: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      decide_lead_appeal: {
        Args: { _id: string; _note: string; _upheld: boolean }
        Returns: Json
      }
      decide_lead_dispute: {
        Args: { _id: string; _note: string; _upheld: boolean }
        Returns: Json
      }
      dedupe_media_jsonb: {
        Args: { _arr: Json; _blocked?: Json }
        Returns: Json
      }
      delete_campaign_post: {
        Args: {
          p_entire_series?: boolean
          p_post_id: string
          p_workspace_owner_id: string
        }
        Returns: Json
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delete_leads_cascade: { Args: { _ids: string[] }; Returns: number }
      demo_developer_projects: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      demo_link_code: { Args: { _user: string }; Returns: string }
      demo_top_developers: {
        Args: Record<PropertyKey, never>
        Returns: {
          developer_id: string
          developer_name: string
          logo_url: string
          project_count: number
          projects: Json
          unit_count: number
        }[]
      }
      developer_fees_valid: {
        Args: { _deal: string; _fees: Json; _price: number }
        Returns: boolean
      }
      developer_subscription_active: {
        Args: { _workspace: string }
        Returns: boolean
      }
      dismiss_lead_whatsapp_scan_task: {
        Args: { _scan_id: string; _task_id: string }
        Returns: Json
      }
      dispatch_automation_run: { Args: { _run_id: string }; Returns: undefined }
      dispatch_broker_import_retry: {
        Args: { _id: string; _schedule_name: string }
        Returns: undefined
      }
      dispatch_broker_registry_batch: {
        Args: { _id: string }
        Returns: undefined
      }
      dispatch_developer_import_retry: {
        Args: { _id: string; _schedule_name: string }
        Returns: undefined
      }
      dispatch_smart_notification: {
        Args: {
          _detail: string
          _event_type: string
          _lead_id: string
          _lead_name: string
          _user_id: string
        }
        Returns: undefined
      }
      dispute_audit: {
        Args: { _action: string; _details: Json; _id: string }
        Returns: undefined
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_calendar_autosync: {
        Args: { _record_id: string; _table: string }
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      enqueue_personal_wa_campaign: {
        Args: {
          _ack: boolean
          _batch: string
          _instance: string
          _kind: string
          _message: string
          _owner: string
          _targets: Json
        }
        Returns: Json
      }
      enqueue_personal_wa_campaign_media: {
        Args: {
          _ack: boolean
          _batch: string
          _instance: string
          _kind: string
          _media: Json
          _message: string
          _owner: string
          _targets: Json
        }
        Returns: Json
      }
      enqueue_personal_wa_campaign_named: {
        Args: {
          _ack: boolean
          _batch: string
          _instance: string
          _kind: string
          _media: Json
          _message: string
          _name: string
          _owner: string
          _targets: Json
        }
        Returns: Json
      }
      enqueue_waiting_broker_avatars: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ensure_affiliate_onboarding_access: {
        Args: { _affiliate_user_id: string }
        Returns: string
      }
      ensure_credit_wallet: { Args: { _user_id: string }; Returns: string }
      ensure_profile_row: { Args: { _uid: string }; Returns: undefined }
      ensure_rita_crm_contact: {
        Args: {
          _email?: string
          _full_name: string
          _notes?: string
          _origin?: string
          _phone: string
          _source_user_id?: string
        }
        Returns: string
      }
      execute_readonly_query: { Args: { query_text: string }; Returns: Json }
      expire_broker_license_grace: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ext_claim_jobs: {
        Args: { _limit?: number; _token: string; _user_agent?: string }
        Returns: Json
      }
      ext_create_pairing: { Args: { _label?: string }; Returns: Json }
      ext_group_post_guard: {
        Args: {
          _group: string
          _owner: string
          _rejection?: string
          _token: string
        }
        Returns: Json
      }
      ext_is_active: { Args: { _ws: string }; Returns: boolean }
      ext_metrics_targets: {
        Args: { _limit?: number; _token: string }
        Returns: Json
      }
      ext_report_job: {
        Args: {
          _job_id: string
          _ok: boolean
          _post_url?: string
          _reason?: string
          _token: string
        }
        Returns: Json
      }
      ext_report_metrics: {
        Args: {
          _comments: number
          _job_id: string
          _likes: number
          _shares: number
          _token: string
        }
        Returns: Json
      }
      fb_claim_cloud_group_post: { Args: { _job: string }; Returns: boolean }
      fb_claim_group_join: {
        Args: { _job: string; _token: string }
        Returns: boolean
      }
      fb_group_key: { Args: { _value: string }; Returns: string }
      fb_group_rejection: { Args: { _reason: string }; Returns: boolean }
      fb_job_page_id: {
        Args: {
          q: Omit<
            Database["public"]["Tables"]["campaign_activity_queue"]["Row"],
            Database["public"]["Tables"]["campaign_activity_queue"]["ComputedFields"]
          >
        }
        Returns: string
      }
      fb_monitor_claim_reply: {
        Args: {
          _actor: string
          _body: string
          _key: string
          _match: string
          _version: number
        }
        Returns: string
      }
      fb_monitor_claim_send: {
        Args: {
          _actor: string
          _body: string
          _channel: string
          _key: string
          _match: string
          _require_autopilot: boolean
          _version: number
        }
        Returns: string
      }
      fb_monitor_finish_reply: {
        Args: {
          _error: string
          _outbox: string
          _status: string
          _token: string
          _workspace: string
        }
        Returns: boolean
      }
      fb_prepare_cloud_group_post: { Args: { _job: string }; Returns: boolean }
      fb_rebalance_all_group_pools: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      fb_rebalance_group_pool: { Args: { _owner: string }; Returns: number }
      fb_record_post_attempt_outcome: {
        Args: { _error: string; _job: string; _ok: boolean }
        Returns: undefined
      }
      fill_empty_gender_for: { Args: { _uid: string }; Returns: undefined }
      finalize_admin_broker_setup: {
        Args: { _license: string; _user_id: string }
        Returns: undefined
      }
      finalize_manual_pending_office: {
        Args: {
          _actor: string
          _city: string
          _license: string
          _name: string
          _office: string
          _request: string
          _user: string
        }
        Returns: undefined
      }
      finalize_manual_pending_office_contacts: {
        Args: {
          _actor: string
          _city: string
          _email: string
          _gender: string
          _license: string
          _name: string
          _office: string
          _phone: string
          _request: string
          _user: string
          _whatsapp: string
        }
        Returns: undefined
      }
      finalize_personal_wa_additional_disconnect: {
        Args: { _account: string; _instance: string; _owner: string }
        Returns: boolean
      }
      finalize_queued_broker_setup: {
        Args: {
          _actor: string
          _job: string
          _license: string
          _user_id: string
        }
        Returns: undefined
      }
      finish_broker_registry_item: {
        Args: {
          _batch: string
          _item: string
          _retry?: boolean
          _status: string
          _token: string
        }
        Returns: boolean
      }
      finish_broker_scanner_reconnect: {
        Args: { _ok: boolean; _reason?: string; _token: string }
        Returns: boolean
      }
      finish_broker_whatsapp_avatar: {
        Args: {
          _broker: string
          _outcome: string
          _phone: string
          _token: string
          _url?: string
        }
        Returns: boolean
      }
      finish_broker_whatsapp_discovery: {
        Args: {
          _error?: string
          _id: string
          _phone: string
          _retry_seconds?: number
          _token: string
          _worker: string
        }
        Returns: Json
      }
      finish_developer_import_identity: {
        Args: {
          _developer: string
          _key: string
          _token: string
          _workspace: string
        }
        Returns: undefined
      }
      finish_import_invitation_followup: {
        Args: {
          _error: string
          _message: string
          _message_id: string
          _user: string
        }
        Returns: undefined
      }
      finish_market_scrape_run: {
        Args: {
          _error?: string
          _new_rows?: number
          _scraped?: number
          _shared?: number
          _status?: string
          _token: string
        }
        Returns: undefined
      }
      finish_personal_wa_job: {
        Args: {
          _claim: string
          _error: string
          _job: string
          _provider_id: string
        }
        Returns: boolean
      }
      finish_rita_whatsapp_links: {
        Args: {
          _error?: string
          _id: string
          _provider_id?: string
          _status: string
        }
        Returns: undefined
      }
      finish_social_draft: {
        Args: { _content?: string; _request: string }
        Returns: Json
      }
      finish_task_whatsapp_reminder: {
        Args: { _message_id?: string; _status: string; _task: string }
        Returns: undefined
      }
      gdpr_delete_lead: { Args: { _lead_id: string }; Returns: Json }
      gen_referral_code: { Args: Record<PropertyKey, never>; Returns: string }
      get_account_integrations: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_affiliate_call_attempts: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          callback_reason: string
          created_at: string
          duration_seconds: number
          id: string
          is_mine: boolean
          lead_id: string
          lead_name: string
          lead_phone: string
          listing_id: string
          needs_callback: boolean
          recording_url: string
          status: string
          summary: string
          transcript_text: string
        }[]
      }
      get_affiliate_chat_messages: {
        Args: { p_lead_id: string }
        Returns: {
          ai_assisted: boolean
          channel: string
          content: string
          created_at: string
          direction: string
          id: string
          platform: string
          sender_type: string
        }[]
      }
      get_affiliate_chats: {
        Args: Record<PropertyKey, never>
        Returns: {
          ai_autopilot: boolean
          city: string
          full_name: string
          last_channel: string
          last_direction: string
          last_message: string
          last_message_at: string
          lead_id: string
          message_count: number
          phone_number: string
          profile_picture_url: string
        }[]
      }
      get_affiliate_contacts: {
        Args: Record<PropertyKey, never>
        Returns: {
          city: string
          created_at: string
          deal_type: string
          earned_amount: number
          email: string
          full_name: string
          last_interaction_at: string
          lead_id: string
          lead_stage: string
          listing_id: string
          message_count: number
          neighborhood: string
          phone_number: string
          profile_picture_url: string
          settlement_status: string
          status: string
          submission_status: string
        }[]
      }
      get_affiliate_marketplace: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          agency_logo_url: string
          approved_at: string
          asking_price: number
          broker_id: string
          broker_license_number: string
          broker_name: string
          city: string
          deal_type: string
          image_url: string
          listing_id: string
          media_photos: Json
          office_name: string
          property_title: string
          reward_amount: number
          reward_type: string
          rooms: number
          slug: string
          sqm: number
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
        }[]
      }
      get_affiliate_marketplace_map: {
        Args: { _user_id: string }
        Returns: {
          address: string
          agency_logo_url: string
          approved_at: string
          asking_price: number
          broker_id: string
          broker_license_number: string
          broker_name: string
          city: string
          deal_type: string
          image_url: string
          latitude: number
          listing_id: string
          longitude: number
          media_photos: Json
          neighborhood: string
          office_name: string
          property_title: string
          property_type: string
          reward_amount: number
          reward_type: string
          rooms: number
          slug: string
          sqm: number
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
          tier4_amount: number
          tier4_type: string
        }[]
      }
      get_affiliate_marketplace_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          agency_logo_url: string
          approved_at: string
          asking_price: number
          broker_id: string
          broker_license_number: string
          broker_name: string
          city: string
          deal_type: string
          image_url: string
          listing_id: string
          media_photos: Json
          neighborhood: string
          office_name: string
          property_title: string
          property_type: string
          reward_amount: number
          reward_type: string
          rooms: number
          slug: string
          sqm: number
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
        }[]
      }
      get_affiliate_marketplace_v3: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          agency_logo_url: string
          approved_at: string
          asking_price: number
          broker_id: string
          broker_license_number: string
          broker_name: string
          city: string
          deal_type: string
          image_url: string
          latitude: number
          listing_id: string
          longitude: number
          media_photos: Json
          neighborhood: string
          office_name: string
          property_title: string
          property_type: string
          reward_amount: number
          reward_type: string
          rooms: number
          slug: string
          sqm: number
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
          tier4_amount: number
          tier4_type: string
        }[]
      }
      get_affiliate_posts: {
        Args: Record<PropertyKey, never>
        Returns: {
          campaign_name: string
          channel: string
          comment_count: number
          created_at: string
          failure_reason: string
          first_comment: string
          group_ids: Json
          id: string
          like_count: number
          listing_id: string
          media_urls: Json
          message_body: string
          sent_at: string
          share_count: number
          status: string
          view_count: number
        }[]
      }
      get_affiliate_referral_listings: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          agency_logo_url: string
          approved_at: string
          asking_price: number
          broker_id: string
          broker_license_number: string
          broker_name: string
          city: string
          deal_type: string
          image_url: string
          latitude: number
          listing_id: string
          longitude: number
          media_photos: Json
          neighborhood: string
          office_name: string
          property_title: string
          property_type: string
          reward_amount: number
          reward_type: string
          rooms: number
          slug: string
          sqm: number
          tier1_amount: number
          tier2_amount: number
          tier3_amount: number
          tier3_type: string
          tier4_amount: number
          tier4_type: string
        }[]
      }
      get_agency_phone_admin: { Args: { _owner_id: string }; Returns: string }
      get_broker_discovery_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_broker_invite_precheck: {
        Args: { _ids: string[]; _since: string }
        Returns: {
          broker_id: string
          found_phone: string
          full_name: string
          job_status: string
          name_ok: boolean
          result: string
          saved_phone: string
        }[]
      }
      get_broker_license_state: { Args: { _user_id: string }; Returns: Json }
      get_broker_registry_batch: { Args: { _id?: string }; Returns: Json }
      get_broker_wa_audit_sample: {
        Args: Record<PropertyKey, never>
        Returns: {
          auto: boolean
          auto_outcome: string
          auto_resend_status: string
          broker_id: string
          checked_at: string
          created_at: string
          fixed_at: string
          found_phone: string
          full_name: string
          invite_reset_at: string
          job_status: string
          job_updated_at: string
          last_error: string
          name_ok: boolean
          reply_deadline: string
          reply_text: string
          result: string
          saved_phone: string
          send_reserved_at: string
        }[]
      }
      get_broker_wa_recheck_one: {
        Args: { _broker: string }
        Returns: {
          ahead: number
          checked_at: string
          created_at: string
          fixed_at: string
          found_phone: string
          job_status: string
          result: string
          saved_phone: string
        }[]
      }
      get_broker_wa_recheck_status: {
        Args: { _ids: string[] }
        Returns: {
          auto_outcome: string
          auto_resend_status: string
          broker_id: string
          created_at: string
          found_phone: string
          job_status: string
          result: string
        }[]
      }
      get_broker_wa_reply_names: {
        Args: { _ids: string[] }
        Returns: {
          alias_ok: boolean
          broker_id: string
          name: string
          name_key: string
          review_state: string
          seen_at: string
        }[]
      }
      get_broker_whatsapp_batch_progress: {
        Args: { _id: string }
        Returns: Json
      }
      get_business_performance: {
        Args: { days_window?: number; user_uuid: string }
        Returns: Json
      }
      get_credits_per_ils: { Args: Record<PropertyKey, never>; Returns: number }
      get_developer_subscription_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_dispute_evidence: { Args: { _id: string }; Returns: Json }
      get_effective_meta_page:
        | {
            Args: Record<PropertyKey, never>
            Returns: {
              has_token: boolean
              is_shared: boolean
              owner_id: string
              page_avatar_url: string
              page_id: string
              page_name: string
            }[]
          }
        | {
            Args: { _owner: string }
            Returns: {
              has_token: boolean
              is_shared: boolean
              owner_id: string
              page_avatar_url: string
              page_id: string
              page_name: string
            }[]
          }
      get_fb_posting_capacity: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_followup_suggestions: { Args: { _user_id: string }; Returns: Json }
      get_group_posting_progress: {
        Args: { _campaign_log_ids: string[] }
        Returns: {
          campaign_log_id: string
          completed: number
          failed: number
          pending: number
          processing: number
          stalled: number
          total: number
        }[]
      }
      get_growth_analytics: { Args: Record<PropertyKey, never>; Returns: Json }
      get_homely_admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_homely_password: { Args: { _user_id: string }; Returns: string }
      get_import_broker_property_counts: {
        Args: { _id: string }
        Returns: {
          broker_id: string
          saved_count: number
        }[]
      }
      get_invite_bonus_settings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_lead_enrichment: { Args: { _lead_id: string }; Returns: Json }
      get_lead_price_recommendation: {
        Args: { _city?: string; _deal_type: string }
        Returns: Json
      }
      get_lead_type_conversion: {
        Args: { _days?: number; _owner: string }
        Returns: {
          clicks: number
          closed: number
          lead_type: string
          leads: number
        }[]
      }
      get_listing_profile_targets: {
        Args: { _listing_ids: string[] }
        Returns: {
          listing_id: string
          office_user_id: string
          profile_user_id: string
        }[]
      }
      get_listing_publishers: {
        Args: { _listing_ids: string[] }
        Returns: {
          listing_id: string
          publisher_logo: string
          publisher_name: string
          publisher_user_name: string
          workspace_owner_id: string
        }[]
      }
      get_market_pool_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          claimed_at: string
          finished_at: string
          new_count: number
        }[]
      }
      get_match_stats: { Args: { p_user_id: string }; Returns: Json }
      get_my_ad_details: { Args: { _listing_id: string }; Returns: Json }
      get_my_ad_history: {
        Args: { _listing_id: string; _offset?: number }
        Returns: Json
      }
      get_my_ads_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          affiliates: number
          asking_price: number
          city: string
          clicks: number
          deal_type: string
          image_url: string
          is_hidden: boolean
          listing_id: string
          relation: string
          slug: string
          title: string
          views: number
        }[]
      }
      get_my_ads_stats_for: {
        Args: { _workspace: string }
        Returns: {
          address: string
          affiliates: number
          asking_price: number
          city: string
          clicks: number
          deal_type: string
          image_url: string
          is_hidden: boolean
          listing_id: string
          relation: string
          slug: string
          title: string
          views: number
        }[]
      }
      get_my_new_earnings: {
        Args: { _since: string }
        Returns: {
          amount_ils: number
          created_at: string
          id: string
          type: string
        }[]
      }
      get_my_partner_referrals: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_partner_submissions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_payment_invoices: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_ils: number
          auto_topup: boolean
          invoice_number: string
          invoice_url: string
          order_id: string
          paid_at: string
          title: string
        }[]
      }
      get_my_referral_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_my_referral_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_signup_bonus: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_subscription_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_my_wallet: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_wallet_ledger: { Args: { _limit?: number }; Returns: Json }
      get_my_workspaces: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: string
          is_office: boolean
          is_self: boolean
          last_accessed_at: string
          owner_avatar_url: string
          owner_email: string
          owner_full_name: string
          owner_phone: string
          role: string
          user_id: string
          workspace_logo_landscape_url: string
          workspace_logo_square_url: string
          workspace_logo_url: string
          workspace_name: string
          workspace_owner_id: string
        }[]
      }
      get_outcome_intelligence: {
        Args: { _days?: number; _user_id: string }
        Returns: Json
      }
      get_platform_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_property_referral_link: {
        Args: { _listing_id: string }
        Returns: string
      }
      get_public_lead_price_bounds: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_public_platform_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          daily_bonus_credits: number
          monthly_free_credits: number
          personal_wa_trial_days: number
          platform_mode: string
          welcome_bonus_credits: number
        }[]
      }
      get_publishing_history: {
        Args: { _limit?: number; _offset?: number }
        Returns: {
          activity_type: string
          comments_count: number
          completed_at: string
          created_at: string
          id: string
          last_error: string
          likes_count: number
          page_id: string
          page_name: string
          publication_status: string
          scheduled_for: string
          status: string
          target_label: string
          target_ref: string
          total_count: number
        }[]
      }
      get_scraping_usage_report: { Args: { _days?: number }; Returns: Json }
      get_sidebar_counts: { Args: { _ws: string }; Returns: Json }
      get_signup_bonus_settings: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_system_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          integration: string
          last_failure_at: string
          recent_failures: number
          status: string
        }[]
      }
      get_template_performance: {
        Args: { user_uuid: string }
        Returns: {
          ghosted_count: number
          lost_count: number
          pending_count: number
          qualified_count: number
          scheduled_count: number
          success_rate: number
          template_key: string
          template_label: string
          total_leads: number
          won_count: number
        }[]
      }
      get_transparency_charges: {
        Args: { _filter: string; _side: string }
        Returns: {
          created_at: string
          dispute_status: string
          gross: number
          id: string
          listing_id: string
          title: string
        }[]
      }
      get_transparency_shared_listing_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_transparency_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_user_balance: {
        Args: { _user_id: string }
        Returns: {
          balance: number
          mtd_spend: number
          total_spend: number
          total_topups: number
        }[]
      }
      get_verified_user_roles: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      get_workspace_inventory_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          inventory_count: number
          inventory_kind: string
          workspace_owner_id: string
        }[]
      }
      get_workspace_mailbox: { Args: Record<PropertyKey, never>; Returns: Json }
      get_workspace_member_ids: {
        Args: { _owner: string }
        Returns: {
          user_id: string
        }[]
      }
      get_workspace_owner_roles: { Args: { _owner: string }; Returns: string[] }
      grant_monthly_free_credits_all: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      grant_monthly_free_credits_for: {
        Args: { _owner: string }
        Returns: number
      }
      group_post_lineage_jobs: {
        Args: { _log_id: string; _owner: string }
        Returns: {
          job_id: string
          own: boolean
        }[]
      }
      guess_gender_from_name: { Args: { _full: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_verified_broker_license: { Args: { _uid: string }; Returns: boolean }
      heartbeat_broker_whatsapp_job: {
        Args: { _id: string; _token: string; _worker: string }
        Returns: boolean
      }
      import_crm_leads: {
        Args: { _rows: Json }
        Returns: {
          id: string
        }[]
      }
      import_job_auto_recoverable: {
        Args: { _checkpoint: Json; _status: string }
        Returns: boolean
      }
      imported_account_inventory_counts: {
        Args: { owner_ids: string[] }
        Returns: {
          apartments: number
          drafts: number
          projects: number
          user_id: string
        }[]
      }
      imported_broker_license_state: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      imported_broker_license_verified: {
        Args: { _uid: string }
        Returns: boolean
      }
      in_current_workspace: { Args: { _row_owner: string }; Returns: boolean }
      inbox_favorite_target_access: {
        Args: { _kind: string; _target: string; _workspace: string }
        Returns: boolean
      }
      inquiry_is_suspicious: { Args: { _phone: string }; Returns: boolean }
      internal_call_headers: { Args: Record<PropertyKey, never>; Returns: Json }
      invite_friend_ready: { Args: { _user: string }; Returns: boolean }
      invited_broker_call_phone: { Args: { _broker: string }; Returns: string }
      invited_greeting_name: {
        Args: { _broker?: string; _code?: string }
        Returns: string
      }
      is_admin_or_above: { Args: { _uid: string }; Returns: boolean }
      is_affiliate: { Args: { _user_id?: string }; Returns: boolean }
      is_ai_autopilot_enabled: { Args: { _user_id: string }; Returns: boolean }
      is_ai_paused: { Args: { _user_id: string }; Returns: boolean }
      is_broker_or_admin: { Args: { _user_id: string }; Returns: boolean }
      is_community_chat_member: { Args: { _user: string }; Returns: boolean }
      is_community_group_member: {
        Args: { _group: string; _user: string }
        Returns: boolean
      }
      is_demo_viewer: { Args: { _uid: string }; Returns: boolean }
      is_junior_agent: { Args: { _user_id: string }; Returns: boolean }
      is_on_trial_plan: { Args: { _user_id: string }; Returns: boolean }
      is_placeholder_lead_phone: { Args: { _phone: string }; Returns: boolean }
      is_removal_request: { Args: { _text: string }; Returns: boolean }
      is_team_member: { Args: { _user_id: string }; Returns: boolean }
      is_trial_active: { Args: { _user_id: string }; Returns: boolean }
      is_user_banned: { Args: { _u: string }; Returns: boolean }
      is_workspace_member:
        | { Args: { _owner: string; _user: string }; Returns: boolean }
        | { Args: { _owner_id: string }; Returns: boolean }
      is_workspace_member_phone: {
        Args: { _owner: string; _phone: string }
        Returns: boolean
      }
      join_phone_status: { Args: { _phone: string }; Returns: Json }
      lead_identity_keys: {
        Args: {
          _lead: Omit<
            Database["public"]["Tables"]["leads"]["Row"],
            Database["public"]["Tables"]["leads"]["ComputedFields"]
          >
        }
        Returns: string[]
      }
      lead_profile_access: {
        Args: { _lead: string }
        Returns: {
          avatar_url: string
          can_manage: boolean
          category: string
          city: string
          full_name: string
          id: string
          phone_number: string
        }[]
      }
      lead_timeline_counts: {
        Args: { _lead_ids: string[] }
        Returns: {
          events: number
          lead_id: string
        }[]
      }
      leads_last_activity: {
        Args: { _lead_ids: string[] }
        Returns: {
          content: string
          created_at: string
          kind: string
          lead_id: string
        }[]
      }
      leads_last_message: {
        Args: { _lead_ids: string[] }
        Returns: {
          channel: string
          content: string
          created_at: string
          direction: string
          lead_id: string
          status: string
        }[]
      }
      leftover_lead_price: { Args: { _charge_id: string }; Returns: number }
      lifecycle_rank: { Args: { _s: string }; Returns: number }
      list_leftover_leads: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          gross: number
          id: string
          lead_name: string
          lead_phone: string
          listing_id: string
          listing_label: string
          price: number
          purchased_at: string
          tier: number
        }[]
      }
      listing_daily_cap_reached: {
        Args: { _listing_id: string }
        Returns: boolean
      }
      listing_embedding_text: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["listings"]["Row"],
            Database["public"]["Tables"]["listings"]["ComputedFields"]
          >
        }
        Returns: string
      }
      listing_photo_pool: { Args: { _listing_id: string }; Returns: string[] }
      listing_source_identity: {
        Args: { _external: string; _source: string; _url: string }
        Returns: string
      }
      listing_tier_cap_reached: {
        Args: { _listing_id: string; _tier: number }
        Returns: boolean
      }
      manage_community_group_member: {
        Args: { _add: boolean; _group: string; _member: string }
        Returns: undefined
      }
      mark_broker_declined_reply: {
        Args: { _broker: string; _message: string; _text: string }
        Returns: boolean
      }
      mark_community_group_read: {
        Args: { _group: string; _message: string }
        Returns: undefined
      }
      mark_group_posts_published: {
        Args: { _campaign_log_id: string }
        Returns: number
      }
      market_pool_coverage: {
        Args: { _since?: string }
        Returns: {
          city: string
          deal_type: string
          listings: number
          newest_published_at: string
        }[]
      }
      marketing_add_client: {
        Args: { _contact_name?: string; _contact_phone?: string; _name: string }
        Returns: string
      }
      marketing_add_project: {
        Args: {
          _city?: string
          _developer: string
          _name: string
          _status?: string
        }
        Returns: string
      }
      marketing_add_unit: {
        Args: {
          _count: number
          _price: number
          _project: string
          _rooms: number
          _size_sqm: number
          _type: string
        }
        Returns: undefined
      }
      marketing_client_projects: { Args: { _developer: string }; Returns: Json }
      marketing_my_clients: { Args: Record<PropertyKey, never>; Returns: Json }
      match_broker_wa_scanner_reply_by_name: {
        Args: { _event: string }
        Returns: string
      }
      match_knowledge_chunks: {
        Args: {
          match_count?: number
          match_user_id: string
          query_embedding: string
        }
        Returns: {
          content: string
          document_id: string
          document_title: string
          id: string
          similarity: number
        }[]
      }
      match_listings_to_lead: {
        Args: {
          p_lead_id: string
          p_match_count?: number
          p_query_embedding: string
        }
        Returns: {
          asking_price: number
          description: string
          features: Json
          id: string
          property_title: string
          similarity: number
          slug: string
        }[]
      }
      match_system_rules: {
        Args: { _k?: number; _query_embedding: string; _workspace: string }
        Returns: {
          actor_role: string
          id: string
          rule_text: string
          signal: string
          similarity: number
          source: string
          weight: number
        }[]
      }
      matcher_periodic_sweep: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      media_dedupe_key: { Args: { _url: string }; Returns: string }
      merge_lead_into: {
        Args: { _source: string; _target: string }
        Returns: string
      }
      merge_lead_pair: {
        Args: { _dup: string; _primary: string }
        Returns: undefined
      }
      monitor_distribution_queue: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      monitoring_activity_paused: { Args: { _ws: string }; Returns: boolean }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      my_demo_view_type: { Args: Record<PropertyKey, never>; Returns: string }
      my_marketing_company_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      my_short_link_stats: {
        Args: { _code: string }
        Returns: {
          clicks: number
          first_click: string
          last_click: string
          signed_in: number
        }[]
      }
      my_yad2_import_gap: { Args: { _owner: string }; Returns: Json }
      my_yad2_project_gap: { Args: { _owner: string }; Returns: Json }
      note_broker_outreach_inbound: {
        Args: { _message: string; _phone: string }
        Returns: undefined
      }
      notify_broker_upgrade: {
        Args: { _id: string; _status: string; _uid: string }
        Returns: undefined
      }
      official_broker_name: {
        Args: { _license: string; _uid: string }
        Returns: string
      }
      official_license_exists: { Args: { _number: string }; Returns: boolean }
      open_lead_dispute: {
        Args: { _charge_id: string; _details?: string; _reason: string }
        Returns: Json
      }
      override_trust_score: {
        Args: { _reason: string; _score: number; _user_id: string }
        Returns: Json
      }
      owned_marketing_company_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      partner_can_view_closing: { Args: { _user_id: string }; Returns: boolean }
      pay_invite_join_bonus: {
        Args: { _deal?: string; _referral: string }
        Returns: string
      }
      pending_broker_scanner_continuations: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          batch_id: string | null
          broker_id: string
          consent_at: string | null
          created_at: string
          created_by: string
          discovered_phone: string | null
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          message_id: string | null
          next_attempt_at: string
          outreach: boolean
          source_url: string
          status: string
          updated_at: string
          worker_id: string | null
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_whatsapp_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      pending_import_account_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      personal_wa_access: {
        Args: { _consume?: boolean; _instance?: string; _owner: string }
        Returns: boolean
      }
      personal_wa_subscription_active: {
        Args: { _owner: string }
        Returns: boolean
      }
      personal_wa_trial_interval: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      post_media_source_key: { Args: { _url: string }; Returns: string }
      prepare_account_self_deletion: {
        Args: {
          _code_hash: string
          _email: string
          _phone: string
          _uid: string
        }
        Returns: Json
      }
      prepare_broker_invite_queue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      prepare_invited_broker_reply:
        | { Args: { _phone: string }; Returns: Json }
        | { Args: { _message: string; _phone: string }; Returns: Json }
      prepare_personal_wa_additional_account: {
        Args: { _owner: string }
        Returns: string
      }
      profile_management_access: { Args: { _user: string }; Returns: boolean }
      promote_broker_wa_scanner_job: {
        Args: { _actor: string; _job: string }
        Returns: boolean
      }
      publish_developer_project: {
        Args: { _project: string; _unit_key?: string }
        Returns: Json
      }
      publisher_sms_verified: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      purchase_leftover_lead: { Args: { _charge_id: string }; Returns: Json }
      queue_autopilot_messages: {
        Args: {
          p_campaign_id?: string
          p_lead_ids: string[]
          p_max_delay_sec?: number
          p_message: string
          p_min_delay_sec?: number
          p_template_id?: string
        }
        Returns: {
          first_scheduled_at: string
          last_scheduled_at: string
          queued_count: number
        }[]
      }
      queue_import_invitation_followup: {
        Args: { p_user: string }
        Returns: undefined
      }
      queue_listing_capped: { Args: { _payload: Json }; Returns: boolean }
      queue_personal_wa_contact_sync: {
        Args: { _instance: string; _owner: string }
        Returns: undefined
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      reconcile_broker_voice_statuses: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      reconcile_rita_whatsapp_statuses: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_app_feedback: {
        Args: {
          _body: string
          _content: string
          _id: string
          _sender: string
          _topic: string
          _user: string
        }
        Returns: Json
      }
      record_app_feedback_files: {
        Args: {
          _body: string
          _content: string
          _files: Json
          _id: string
          _sender: string
          _topic: string
          _user: string
        }
        Returns: Json
      }
      record_broker_outreach_reply:
        | {
            Args: {
              _broker: string
              _kind: string
              _message: string
              _reply_to: string
              _text: string
            }
            Returns: Json
          }
        | {
            Args: {
              _broker: string
              _message: string
              _reply_to: string
              _text: string
            }
            Returns: undefined
          }
      record_broker_wa_reply_name: {
        Args: {
          _actor: string
          _broker: string
          _event: string
          _evidence: string
          _job: string
          _text: string
          _trusted: boolean
        }
        Returns: undefined
      }
      record_broker_wa_scanner_error: {
        Args: { _immediate?: boolean; _kind: string; _reason: string }
        Returns: undefined
      }
      record_deleted_contact: {
        Args: { _name: string; _phones: string[]; _user: string }
        Returns: number
      }
      record_interaction_message: {
        Args: {
          _content: string
          _created_at?: string
          _direction: string
          _external_id?: string
          _lead_id: string
          _metadata?: Json
          _platform: string
          _sender_type: string
        }
        Returns: string
      }
      record_lead_type_click: {
        Args: { _lead_type: string; _listing_id: string }
        Returns: undefined
      }
      record_link_click: {
        Args: { _code: string; _ua?: string }
        Returns: Json
      }
      record_property_referral_inquiry: {
        Args: { _code: string; _lead_id: string; _listing_id: string }
        Returns: string
      }
      record_rita_outreach_message: {
        Args: {
          _at?: string
          _channel: string
          _content: string
          _external_id: string
          _kind?: string
          _phone?: string
          _role: string
          _user: string
        }
        Returns: string
      }
      record_rita_whatsapp_message: {
        Args: {
          _content: string
          _external_id: string
          _kind?: string
          _phone: string
          _role: string
          _user?: string
        }
        Returns: string
      }
      record_rita_whatsapp_status: {
        Args: { _delivery_id: string; _payload: Json }
        Returns: number
      }
      record_signup_source: { Args: { _source: Json }; Returns: undefined }
      recover_broker_whatsapp_jobs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_daily_bonus_all: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_daily_bonus_for: { Args: { _owner: string }; Returns: number }
      register_as_affiliate: {
        Args: { _display_name?: string; _phone?: string }
        Returns: Json
      }
      register_as_broker: { Args: { _display_name?: string }; Returns: Json }
      register_as_developer: { Args: { _display_name?: string }; Returns: Json }
      register_as_property_owner: {
        Args: { _display_name?: string }
        Returns: Json
      }
      register_as_property_seeker: {
        Args: { _display_name?: string }
        Returns: Json
      }
      register_referral: { Args: { _code: string }; Returns: Json }
      release_broker_registry_batch: {
        Args: { _id: string; _token: string }
        Returns: undefined
      }
      release_fb_group_post_slot: {
        Args: { _group: string; _owner: string }
        Returns: undefined
      }
      release_personal_wa_additional_provision: {
        Args: { _account: string; _claim: string; _owner: string }
        Returns: undefined
      }
      release_personal_wa_provision: {
        Args: { _claim: string; _owner: string }
        Returns: undefined
      }
      release_scheduler_lock: {
        Args: { _error?: string; _job: string }
        Returns: undefined
      }
      remove_my_broker_license: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      report_app_source: {
        Args: { _host: string; _source: string }
        Returns: undefined
      }
      report_external_import_job: {
        Args: {
          _checkpoint: Json
          _counts: Json
          _error: string
          _id: string
          _release: boolean
          _stage: string
          _status: string
          _token: string
          _worker: string
        }
        Returns: Json
      }
      request_broker_license_review: {
        Args: { _certificate_path: string; _details?: Json; _license: string }
        Returns: Json
      }
      request_imported_license_review: {
        Args: { _license: string }
        Returns: Json
      }
      requeue_stuck_autopilot_jobs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      reserve_broker_wa_scanner_send: {
        Args: { _instance: string; _jitter: number; _phone: string }
        Returns: {
          batch_id: string | null
          broker_id: string
          completed_at: string | null
          consent_at: string
          created_at: string
          created_by: string
          id: string
          instance_id: string | null
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          listing_id: string
          next_source_at: string
          prefilled_message: string | null
          provider_message_id: string | null
          provider_status: number | null
          queue_priority: number
          reply_deadline: string | null
          scanner_phone: string | null
          send_reserved_at: string | null
          send_token: string | null
          source_attempts: number
          source_url: string
          status: string
          target_phone: string | null
          updated_at: string
          verify_only: boolean
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "broker_wa_scanner_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      resolve_broker_wa_reply_name: {
        Args: { _action: string; _broker: string; _name_key: string }
        Returns: Json
      }
      resolve_custom_qr_destination: {
        Args: { code_id: string }
        Returns: string
      }
      resolve_dynamic_qr_destination: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      restart_broker_invitation: {
        Args: { _broker: string; _request: string }
        Returns: Json
      }
      restart_broker_invitation_on_opening: {
        Args: { _message: string; _phone: string }
        Returns: Json
      }
      resume_group_posting: {
        Args: { _campaign_log_id: string }
        Returns: number
      }
      retry_import_repeat: { Args: { _id: string }; Returns: string }
      retry_invite_join_bonus: { Args: { _user: string }; Returns: undefined }
      review_affiliate_license: {
        Args: { _approve: boolean; _reason?: string; _user_id: string }
        Returns: Json
      }
      review_broker_upgrade_request: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: Json
      }
      review_lead_dispute: { Args: { _id: string }; Returns: Json }
      revoke_broker_license: { Args: { _uid: string }; Returns: Json }
      revoke_grow_card_mandate: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      rita_latest_profile_calls: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rita_normalize_phone: { Args: { _raw: string }; Returns: string }
      rita_personal_connected: { Args: { _owner: string }; Returns: boolean }
      rita_request_human_handoff: {
        Args: {
          _action: string
          _channel: string
          _key: string
          _lead: string
          _name: string
          _phone: string
          _summary: string
          _workspace: string
        }
        Returns: Json
      }
      rita_whatsapp_service_window: {
        Args: { _context_id: string; _phone: string }
        Returns: boolean
      }
      run_availability_checks: { Args: { _limit?: number }; Returns: Json }
      rz_is_synthetic_email: { Args: { _e: string }; Returns: boolean }
      rz_phone_label: { Args: { _p: string }; Returns: string }
      save_admin_registry_match: {
        Args: {
          _actor: string
          _batch?: string
          _city: string
          _display_name: string
          _license: string
          _raw_name: string
          _source: string
          _source_updated: string
          _token?: string
          _user: string
        }
        Returns: Json
      }
      save_admin_registry_no_match: {
        Args: {
          _actor: string
          _batch?: string
          _license: string
          _token?: string
          _user: string
        }
        Returns: boolean
      }
      save_grow_card_reference: {
        Args: {
          _brand: string
          _last4: string
          _order_id: string
          _reference: string
        }
        Returns: undefined
      }
      save_pending_broker_gender: {
        Args: { _broker: string; _gender: string }
        Returns: undefined
      }
      save_personal_wa_additional_provision: {
        Args: {
          _account: string
          _claim: string
          _instance: string
          _owner: string
          _token: string
        }
        Returns: boolean
      }
      save_personal_wa_contact_sync: {
        Args: {
          _cursor: number
          _error?: string
          _instance: string
          _owner: string
          _phase: string
          _rows: Json
          _token: string
        }
        Returns: boolean
      }
      save_personal_wa_provision: {
        Args: {
          _claim: string
          _instance: string
          _owner: string
          _token: string
        }
        Returns: boolean
      }
      save_wallet_auto_topup: {
        Args: { _amount_ils: number; _enabled: boolean }
        Returns: undefined
      }
      save_workspace_lead_screening: {
        Args: { _form_fields: Json; _questions: Json; _questions_phone: Json }
        Returns: Json
      }
      scanner_broker_eligible: {
        Args: {
          _broker: string
          _creator: string
          _listing: string
          _source: string
        }
        Returns: boolean
      }
      scanner_reply_candidates: {
        Args: { _event: string }
        Returns: {
          broker_id: string
          id: string
          name_hit: boolean
          provider_message_id: string
          reply_deadline: string
          saved_phone: string
          scanner_phone: string
          send_reserved_at: string
          source_url: string
          status: string
        }[]
      }
      scanner_reply_name: { Args: { _text: string }; Returns: string }
      scanner_reply_names_broker: {
        Args: { _broker: string; _text: string }
        Returns: boolean
      }
      scanner_reply_names_broker_flexible: {
        Args: { _broker: string; _text: string }
        Returns: boolean
      }
      scanner_reply_phone: {
        Args: { _excluded: string[]; _text: string }
        Returns: string
      }
      schedule_import_invitation_followup: {
        Args: { _due: string; _message: string; _user: string }
        Returns: undefined
      }
      schedule_workspace_call: {
        Args: {
          _lead: string
          _notes: string
          _owner: string
          _starts_at: string
        }
        Returns: string
      }
      seed_demo_data: { Args: Record<PropertyKey, never>; Returns: Json }
      select_my_affiliate_plan: {
        Args: { _billing_period?: string; _plan_slug: string }
        Returns: Json
      }
      select_signup_user_type: { Args: { _type: string }; Returns: Json }
      set_active_workspace: { Args: { _owner: string }; Returns: undefined }
      set_broker_license_grace_days: {
        Args: { _days: number }
        Returns: number
      }
      set_card_auto_recharge: {
        Args: { _amount: number; _enabled: boolean; _id: string }
        Returns: undefined
      }
      set_community_conversation_setting: {
        Args: {
          _action: string
          _enabled?: boolean
          _kind: string
          _target: string
        }
        Returns: undefined
      }
      set_credits_per_ils: { Args: { _rate: number }; Returns: number }
      set_developer_company_commissions: {
        Args: { _apply_existing?: boolean; _company: string; _config: Json }
        Returns: Json
      }
      set_homely_broker_disabled: {
        Args: { _disabled: boolean; _reason?: string; _user_id: string }
        Returns: undefined
      }
      set_homely_password: {
        Args: { _password: string; _user_id: string }
        Returns: undefined
      }
      set_import_repeat: {
        Args: { _enabled: boolean; _id: string }
        Returns: Json
      }
      set_invite_bonus_settings: {
        Args: { _friend: number; _referrer: number }
        Returns: Json
      }
      set_my_ads_board_visibility: {
        Args: { _ids: string[]; _visible: boolean }
        Returns: number
      }
      set_referral_leftover_discount: {
        Args: { _referral_id: string; _type: string; _value: number }
        Returns: Json
      }
      set_signup_bonus_settings: {
        Args: { _credits: number }
        Returns: undefined
      }
      set_workspace_email_alias: { Args: { p_alias: string }; Returns: string }
      set_workspace_email_provider: {
        Args: { p_provider: string }
        Returns: string
      }
      shares_workspace_with: {
        Args: { _row_user: string; _viewer: string }
        Returns: boolean
      }
      shift_personal_wa_batch: {
        Args: {
          _batch: string
          _instance: string
          _offset_minutes: number
          _owner: string
        }
        Returns: number
      }
      sidebar_count_sources: { Args: { _ws: string }; Returns: Json }
      social_identity_key: { Args: { _raw: string }; Returns: string }
      spawn_repeated_import: {
        Args: {
          j: Omit<
            Database["public"]["Tables"]["broker_import_jobs"]["Row"],
            Database["public"]["Tables"]["broker_import_jobs"]["ComputedFields"]
          >
        }
        Returns: string
      }
      start_broker_registry_batch: {
        Args: { _actor: string; _targets: string[] }
        Returns: string
      }
      start_broker_signup_grace: {
        Args: { _details: Json; _license: string }
        Returns: Json
      }
      start_broker_wa_audit_for: { Args: { _ids: string[] }; Returns: Json }
      start_broker_wa_audit_next: {
        Args: { _count?: number; _ids: string[] }
        Returns: Json
      }
      start_broker_wa_audit_sample: { Args: { _count?: number }; Returns: Json }
      start_broker_wa_auto_recheck_for: {
        Args: { _ids: string[] }
        Returns: Json
      }
      start_broker_wa_recheck_invited: {
        Args: { _count?: number }
        Returns: Json
      }
      start_broker_wa_recheck_one: { Args: { _broker: string }; Returns: Json }
      start_fresh_broker_import_job: {
        Args: {
          _actor: string
          _checkpoint: Json
          _max: number
          _min: number
          _target: number
        }
        Returns: string
      }
      start_personal_wa_batch_now: {
        Args: { _batch: string; _instance: string; _owner: string }
        Returns: number
      }
      start_selected_broker_whatsapp_batch: {
        Args: { _actor: string; _brokers: string[] }
        Returns: string
      }
      stop_broker_wa_recheck: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      submit_affiliate_license: {
        Args: { _holder_name?: string; _license_number: string }
        Returns: Json
      }
      submit_broker_upgrade_request: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      submit_edited_group_repost: {
        Args: {
          _jobs: Json
          _original_job_ids: string[]
          _post: Json
          _workspace_owner_id: string
        }
        Returns: {
          activity_type: string
          attempts: number
          claim_expires_at: string | null
          claimed_by: string | null
          cloud_attempts: number
          comments_count: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          last_error: string | null
          last_synced_at: string | null
          likes_count: number
          owner_notified_at: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          publication_status: string
          runner: string
          runner_note: string | null
          scheduled_for: string
          shares_count: number
          status: string
          target_label: string | null
          target_ref: string | null
          updated_at: string
          variation_index: number | null
          variations: NonNullable<Json>
          wa_instance_id: string | null
          wa_risk_acknowledged_at: string | null
          workspace_owner_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_activity_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      subscribe_to_plan: { Args: { _plan_name: string }; Returns: Json }
      super_admin_account_ready_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          broker_id: string
          full_name: string
          last_activity: string
        }[]
      }
      super_admin_account_ready_variants: {
        Args: Record<PropertyKey, never>
        Returns: {
          banner: string
          logged_in: number
          opted_out: number
          replied: number
          sent: number
        }[]
      }
      super_admin_agency_identities: {
        Args: { _user_ids: string[] }
        Returns: {
          agency_logo_url: string
          agency_name: string
          user_id: string
        }[]
      }
      super_admin_blocked_contacts: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_exists: boolean
          created_at: string
          full_name: string
          item_key: string
          phone: string
          reason: string
          source_text: string
          user_id: string
        }[]
      }
      super_admin_broker_reply_signals: {
        Args: Record<PropertyKey, never>
        Returns: {
          broker_id: string
          messages: number
          negative: boolean
          positive: boolean
        }[]
      }
      super_admin_broker_wa_rechecked: {
        Args: Record<PropertyKey, never>
        Returns: {
          broker_id: string
        }[]
      }
      super_admin_credit_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance_credits: number
          balance_ils: number
          user_id: string
        }[]
      }
      super_admin_deploy_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      super_admin_global_search: {
        Args: { _q: string }
        Returns: {
          email: string
          extra: string
          id: string
          name: string
          owner_id: string
          owner_name: string
          phone: string
          photo: string
          source: string
        }[]
      }
      super_admin_imported_listing_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          imported_count: number
          user_id: string
        }[]
      }
      super_admin_invite_funnel: {
        Args: { _from?: string; _to?: string }
        Returns: {
          auto_reply: number
          called: number
          delivered: number
          failed: number
          link_requested: number
          logged_in: number
          negative: number
          opted_out: number
          positive: number
          read: number
          replied: number
          sent: number
        }[]
      }
      super_admin_invite_funnel_variants: {
        Args: { _from?: string; _to?: string }
        Returns: {
          banner: string
          delivered: number
          logged_in: number
          opted_out: number
          positive: number
          read: number
          replied: number
          sent: number
          template_name: string
        }[]
      }
      super_admin_mark_functions_deployed: {
        Args: { _names: string[]; _rev: string }
        Returns: number
      }
      super_admin_restore_blocked: {
        Args: { _confirmation: string; _item: string }
        Returns: boolean
      }
      super_admin_rita_transcript: {
        Args: { _limit?: number; _user_id: string }
        Returns: {
          at: string
          channel: string
          content: string
          role: string
        }[]
      }
      super_admin_set_archived: {
        Args: { _archived: boolean; _user_ids: string[] }
        Returns: number
      }
      super_admin_set_credit_balance: {
        Args: {
          _credits: number
          _expected_balance_ils: number
          _user_id: string
        }
        Returns: number
      }
      super_admin_set_user_type: {
        Args: {
          _type: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      super_admin_user_actions: {
        Args: { _days?: number; _user_id: string }
        Returns: {
          at: string
          kind: string
          n: number
        }[]
      }
      super_admin_user_activity: {
        Args: { _limit?: number; _user_id: string }
        Returns: {
          at: string
          detail: string
          kind: string
          title: string
        }[]
      }
      super_admin_user_chat_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          total: number
          user_id: string
        }[]
      }
      super_admin_user_client_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          buyers_count: number
          listings_count: number
          user_id: string
        }[]
      }
      super_admin_user_conversation: {
        Args: { _limit?: number; _user_id: string }
        Returns: {
          at: string
          content: string
          delivery: string
          direction: string
          id: string
          media: Json
          meta: Json
          mode: string
          sender: string
          source: string
        }[]
      }
      super_admin_users_last_activity: {
        Args: Record<PropertyKey, never>
        Returns: {
          activity_count: number
          last_at: string
          last_kind: string
          user_id: string
        }[]
      }
      super_admin_users_last_rita_message: {
        Args: { _ids: string[] }
        Returns: {
          content: string
          created_at: string
          role: string
          user_id: string
        }[]
      }
      super_admin_users_tools: {
        Args: { _ids: string[] }
        Returns: {
          campaigns: number
          docs: number
          monitors: number
          personal_wa: boolean
          user_id: string
        }[]
      }
      suppress_contact: {
        Args: {
          _at?: string
          _message: string
          _phone: string
          _reason: string
          _text: string
          _user: string
        }
        Returns: boolean
      }
      suspend_unverified_broker_roles: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sync_rita_post_call: {
        Args: { _context_id: string; _conversation_id: string; _result: Json }
        Returns: Json
      }
      template_approval_service_window:
        | { Args: { _phone: string }; Returns: boolean }
        | {
            Args: { _phone: string; _phone_number_id: string }
            Returns: boolean
          }
      toraff_phone_digits: { Args: { p: string }; Returns: string }
      tour_stage_label: { Args: { _s: string }; Returns: string }
      track_affiliate_click: { Args: { _code: string }; Returns: undefined }
      track_demo_link: {
        Args: {
          _code: string
          _duration_ms?: number
          _kind: string
          _path?: string
        }
        Returns: undefined
      }
      track_listing_referral_view: {
        Args: { _code?: string; _id_or_slug: string }
        Returns: undefined
      }
      track_listing_view: { Args: { _id_or_slug: string }; Returns: undefined }
      trial_outbound_used: { Args: { _user_id: string }; Returns: number }
      trigger_match_for_lead: {
        Args: { p_lead_id: string }
        Returns: undefined
      }
      trigger_wa_avatar_fetch_for_lead: {
        Args: { p_force?: boolean; p_lead_id: string; p_owner_id?: string }
        Returns: undefined
      }
      unban_user: { Args: { _note: string; _user: string }; Returns: Json }
      upgrade_to_verified_broker: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      upsert_lead_by_social: {
        Args: {
          _email?: string
          _full_name?: string
          _hint_lead_id: string
          _instagram_handle?: string
          _messenger_id?: string
          _phone?: string
          _profile_picture_url?: string
          _telegram_username?: string
        }
        Returns: string
      }
      upsert_lead_from_interaction: {
        Args: {
          _avatar?: string
          _email?: string
          _external_id?: string
          _full_name?: string
          _handle?: string
          _owner?: string
          _phone?: string
          _platform: string
        }
        Returns: string
      }
      valid_signup_full_name: { Args: { _full_name: string }; Returns: boolean }
      verify_internal_secret: { Args: { _secret: string }; Returns: boolean }
      verify_lead_field_enrichment: {
        Args: { _enrichment_id: string }
        Returns: boolean
      }
      wake_personal_wa_contact_sync: {
        Args: { _instance: string; _owner: string }
        Returns: undefined
      }
      wipe_demo_data: { Args: Record<PropertyKey, never>; Returns: Json }
      ws_current_access: { Args: { _ws: string }; Returns: boolean }
      ws_fb_comment_access: { Args: { _comment_id: string }; Returns: boolean }
      ws_fb_post_access: { Args: { _post_id: string }; Returns: boolean }
    }
    Enums: {
      app_role:
        | "admin"
        | "moderator"
        | "user"
        | "super_admin"
        | "agent"
        | "assistant"
        | "junior_agent"
        | "managing_broker"
        | "lead_agent"
        | "affiliate"
        | "property_owner"
        | "property_seeker"
        | "developer"
        | "marketing_company"
      listing_source: "yad2" | "madlan" | "manual"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "moderator",
        "user",
        "super_admin",
        "agent",
        "assistant",
        "junior_agent",
        "managing_broker",
        "lead_agent",
        "affiliate",
        "property_owner",
        "property_seeker",
        "developer",
        "marketing_company",
      ],
      listing_source: ["yad2", "madlan", "manual"],
    },
  },
} as const
