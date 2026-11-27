# Petition Slack Notification Function

This Supabase Edge Function sends a notification to a Slack channel whenever a new signature is added to a petition.

## Function Details

The function:
1. Listens for INSERT events on the `petition_signatures` table
2. Retrieves the petition details
3. Formats a message containing:
   - Petition ID
   - Petition title
   - Signer's display name
   - Signer's comment (if provided)
   - Timestamp of the signature
4. Sends this information to the configured Slack webhook URL

## Deployment

Deploy this function to your Supabase project using the Supabase CLI:

```bash
supabase functions deploy petition-slack-notification
```

## Configuration

The function requires the following environment variables:

- `SUPABASE_URL` - Your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` - Your Supabase service role key

These are automatically provided by Supabase in the Edge Function environment.

## Database Trigger Setup

After deploying the function, you need to create a database trigger to call it when a new signature is added:

1. Navigate to your Supabase project dashboard
2. Go to Database > Triggers
3. Create a new trigger with the following settings:
   - Name: `petition_signatures_slack_notification`
   - Table: `petition_signatures`
   - Events: `INSERT`
   - Function to trigger: `http://localhost:54321/functions/v1/petition-slack-notification` (for local development)
     or `https://[YOUR-PROJECT-REF].supabase.co/functions/v1/petition-slack-notification` (for production)

## Customization

You can customize the Slack message format by modifying the `slackMessage` object in the function. 

BEGIN
  PERFORM
    net.http_post(
      url := 'https://nlwezarmekvpiyifvudk.supabase.co/functions/v1/petition-slack-notification',
      body := jsonb_build_object(
        'type', TG_OP,
        'table', TG_TABLE_NAME,
        'schema', TG_TABLE_SCHEMA,
        'record', row_to_json(NEW)::jsonb
      )
    );
  RETURN NEW;
END; 