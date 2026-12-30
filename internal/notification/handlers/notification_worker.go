package handlers

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"strconv"
	"time"

	"github.com/riverqueue/river"
	"github.com/zitadel/logging"

	"github.com/zitadel/zitadel/internal/api/authz"
	"github.com/zitadel/zitadel/internal/crypto"
	"github.com/zitadel/zitadel/internal/domain"
	"github.com/zitadel/zitadel/internal/eventstore"
	"github.com/zitadel/zitadel/internal/notification/channels"
	"github.com/zitadel/zitadel/internal/notification/channels/smtp"
	"github.com/zitadel/zitadel/internal/notification/senders"
	"github.com/zitadel/zitadel/internal/notification/types"
	"github.com/zitadel/zitadel/internal/query"
	"github.com/zitadel/zitadel/internal/repository/notification"
)

const (
	Code = "Code"
	OTP  = "OTP"
)

// sentTimeout matches the default push timeout of the eventstore. It must not be shorter than the timeout of the job,
// otherwise a short stall of the database would lose events, which are not written again.
const sentTimeout = 15 * time.Second

type NotificationWorker struct {
	river.WorkerDefaults[*notification.Request]

	commands Commands
	queries  *NotificationQueries
	channels types.ChannelChains
	config   WorkerConfig
	now      nowFunc
	// codeOutdated is checked before each attempt, the projection only checks before queueing.
	codeOutdated func(ctx context.Context, request *notification.Request, now time.Time) (bool, error)
	orgQueries   OrgQueries
}

// Timeout implements the Timeout-function of [river.Worker].
// Maximum time a job can run before the context gets canceled.
func (w *NotificationWorker) Timeout(*river.Job[*notification.Request]) time.Duration {
	return w.config.TransactionDuration
}

// Work implements [river.Worker].
func (w *NotificationWorker) Work(ctx context.Context, job *river.Job[*notification.Request]) error {
	ctx = ContextWithNotifier(ctx, job.Args.Aggregate)

	// if the notification is too old, we can directly cancel
	if job.CreatedAt.Add(w.config.MaxTtl).Before(w.now()) {
		return river.JobCancel(errors.New("notification is too old"))
	}

	if w.codeOutdated != nil {
		outdated, err := w.codeOutdated(ctx, job.Args, w.now())
		if err != nil {
			return err
		}
		if outdated {
			logging.WithFields("instanceID", job.Args.Aggregate.InstanceID, "notification", job.Args.Aggregate.ID).
				Info("notification skipped, its code is no longer valid")
			return nil
		}
	}

	// We do not trigger the projection to reduce load on the database. By the time the notification is processed,
	// the user should be projected anyway. If not, it will just wait for the next run.
	// We are aware that the user can change during the time the notification is in the queue.
	notifyUser, err := w.queries.GetNotifyUserByID(ctx, false, job.Args.UserID)
	if err != nil {
		return err
	}

	// The domain claimed event requires the domain as argument, but lacks the user when creating the request event.
	// Since we set it into the request arguments, it will be passed into a potential retry event.
	if job.Args.RequiresPreviousDomain && job.Args.Args != nil && job.Args.Args.Domain == "" {
		job.Args.Args.Domain = domain.EmailAddress(notifyUser.LastEmail).Domain()
	}

	err = w.sendNotificationQueue(ctx, job.Args, strconv.Itoa(int(job.ID)), notifyUser)
	if err == nil {
		return nil
	}
	// if the error explicitly specifies, we cancel the notification
	if errors.Is(err, &channels.CancelError{}) {
		return river.JobCancel(err)
	}
	return err
}

type WorkerConfig struct {
	LegacyEnabled       bool
	Workers             uint8
	TransactionDuration time.Duration
	MaxTtl              time.Duration
	MaxAttempts         uint8
	// SMTPRules are applied to the emails sent through a matching SMTP provider.
	// The first matching rule is applied.
	SMTPRules []smtp.RuleConfig
	// SMTP replaces the email provider of the instance if its host is set.
	SMTP smtp.ProviderConfig
}

// nowFunc makes [time.Now] mockable
type nowFunc func() time.Time

// Sent is called after a notification was sent to set the corresponding event on the aggregate.
// deliveryInfo states the provider an email was sent through,
// or that it was accepted, but intentionally not sent to the provider.
type Sent func(ctx context.Context, commands Commands, id, orgID string, generatorInfo *senders.CodeGeneratorInfo, deliveryInfo senders.DeliveryInfo, args map[string]any) error

var sentHandlers map[eventstore.EventType]Sent

func RegisterSentHandler(eventType eventstore.EventType, sent Sent) {
	if sentHandlers == nil {
		sentHandlers = make(map[eventstore.EventType]Sent)
	}
	sentHandlers[eventType] = sent
}

func NewNotificationWorker(
	config WorkerConfig,
	commands Commands,
	queries *NotificationQueries,
	channels types.ChannelChains,
	orgQueries OrgQueries,
) *NotificationWorker {
	return &NotificationWorker{
		config:   config,
		commands: commands,
		queries:  queries,
		channels: channels,
		now:      time.Now,

		codeOutdated: queries.codeOutdated,
		orgQueries:   orgQueries,
	}
}

var _ river.Worker[*notification.Request] = (*NotificationWorker)(nil)

func (w *NotificationWorker) Register(workers *river.Workers, queues map[string]river.QueueConfig) {
	river.AddWorker(workers, w)
	queues[notification.QueueName] = river.QueueConfig{
		MaxWorkers: int(w.config.Workers),
	}
}

func (w *NotificationWorker) sendNotificationQueue(ctx context.Context, request *notification.Request, jobID string, notifyUser *query.NotifyUser) error {
	// check early that a "sent" handler exists, otherwise we can cancel early
	sentHandler, ok := sentHandlers[request.EventType]
	if !ok {
		logging.Errorf(`no "sent" handler registered for %s`, request.EventType)
		return channels.NewCancelError(fmt.Errorf("no sent handler registered for %s", request.EventType))
	}

	ctx, err := enrichCtx(ctx, request.TriggeredAtOrigin)
	if err != nil {
		return channels.NewCancelError(err)
	}

	var code string
	if request.Code != nil {
		code, err = crypto.DecryptString(request.Code, w.queries.UserDataCrypto)
		if err != nil {
			return err
		}
	}

	colors, err := w.queries.ActiveLabelPolicyByOrg(ctx, request.UserResourceOwner, false)
	if err != nil {
		return err
	}

	translator, err := w.queries.GetTranslatorWithOrgTexts(ctx, request.UserResourceOwner, request.MessageType)
	if err != nil {
		return err
	}

	generatorInfo := new(senders.CodeGeneratorInfo)
	deliveryInfo := new(senders.DeliveryInfo)
	var notify types.Notify
	switch request.NotificationType {
	case domain.NotificationTypeEmail:
		template, err := w.queries.MailTemplateByOrg(ctx, notifyUser.ResourceOwner, false)
		if err != nil {
			return err
		}
		notify = types.SendEmail(ctx, w.channels, string(template.Template), translator, notifyUser, colors, request.EventType, deliveryInfo)
	case domain.NotificationTypeSms:
		notify = types.SendSMS(ctx, w.channels, translator, notifyUser, colors, request.EventType, request.Aggregate.InstanceID, jobID, generatorInfo)
	}

	args := request.Args.ToMap()
	args[Code] = code
	// existing notifications use `OTP` as argument for the code
	if request.IsOTP {
		args[OTP] = code
	}
	if request.MessageType == domain.InviteUserMessageType && w.orgQueries != nil {
		orgArgs, err := inviteArgs(ctx, w.orgQueries, request.UserResourceOwner, notifyUser.PreferredLanguage.String())
		if err != nil {
			return err
		}
		maps.Copy(args, orgArgs)
	}

	if err = notify(request.URLTemplate, args, request.MessageType, request.UnverifiedNotificationChannel); err != nil {
		// a rejected notification is stated on the aggregate and canceled
		return stateRejection(authz.WithInstanceID(ctx, request.Aggregate.InstanceID), w.commands, request.Aggregate, request.EventType, err)
	}

	// The notification is sent, so its event has to be stated even if sending exceeded the timeout of the job.
	sentCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), sentTimeout)
	defer cancel()
	err = sentHandler(authz.WithInstanceID(sentCtx, request.Aggregate.InstanceID), w.commands, request.Aggregate.ID, request.Aggregate.ResourceOwner, generatorInfo, *deliveryInfo, args)
	logging.WithFields("instanceID", request.Aggregate.InstanceID, "notification", request.Aggregate.ID).
		OnError(err).Error("could not set notification event on aggregate")
	return nil
}
