import { useEffect, useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatDateBS, toNepaliDigits } from '../lib/bs-date';
import { Input, Textarea } from './ui/input';
import { Button } from './ui/button';

interface ProductReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

export function ProductReviewsSection({ slug }: { slug: string }) {
  const { lang, user } = useApp();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [count, setCount] = useState(0);
  const [averageRating, setAverageRating] = useState(0);
  const [showForm, setShowForm] = useState(false);

  const [rating, setRating] = useState(5);
  const [authorName, setAuthorName] = useState(user?.full_name || '');
  const [comment, setComment] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadReviews = async () => {
    const res = await apiFetch<{ reviews: ProductReview[]; count: number; averageRating: number }>(
      `/api/public/products/${encodeURIComponent(slug)}/reviews`
    );
    if (res.ok) {
      setReviews(res.data.reviews || []);
      setCount(Number(res.data.count || 0));
      setAverageRating(Number(res.data.averageRating || 0));
    }
  };

  useEffect(() => {
    loadReviews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    const res = await apiFetch<{ ok: boolean; review?: ProductReview }>(
      `/api/public/products/${encodeURIComponent(slug)}/reviews`,
      {
        method: 'POST',
        body: JSON.stringify({
          rating,
          authorName: authorName.trim() || undefined,
          comment: comment.trim(),
          orderNumber: orderNumber.trim() || undefined,
          token: token.trim() || undefined,
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || (lang === 'ne' ? 'समीक्षा पेश गर्न सकिएन।' : 'Could not submit review.'));
      return;
    }
    setSuccess(
      lang === 'ne'
        ? 'धन्यवाद! तपाईंको प्रमाणित समीक्षा प्रकाशित भयो।'
        : 'Thank you! Your verified review has been published.'
    );
    setComment('');
    setOrderNumber('');
    setToken('');
    setShowForm(false);
    loadReviews();
  };

  return (
    <section className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F4F6] pb-4">
        <div className="space-y-1">
          <h2 className="font-semibold text-base sm:text-lg text-[#18181B]">
            {lang === 'ne' ? 'प्रमाणित क्रेता समीक्षा र रेटिङ' : 'Verified Buyer Reviews & Ratings'}
          </h2>
          <div className="flex items-center gap-2 text-sm text-[#1F2937]">
            <span className="inline-flex items-center gap-0.5 text-[#C27D0E]" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`w-4 h-4 ${n <= Math.round(averageRating) ? 'fill-[#F0B44C] text-[#C27D0E]' : 'text-[#D1D5DB]'}`}
                />
              ))}
            </span>
            {count > 0 ? (
              <span className="tabular-nums font-medium">
                {lang === 'ne'
                  ? `${toNepaliDigits(averageRating)} / ५ (${toNepaliDigits(count)} समीक्षा)`
                  : `${averageRating} / 5 (${count} review${count === 1 ? '' : 's'})`}
              </span>
            ) : (
              <span className="text-xs text-[#4B5563]">
                {lang === 'ne' ? 'अहिलेसम्म कुनै समीक्षा छैन' : 'No reviews yet'}
              </span>
            )}
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
          {showForm
            ? lang === 'ne'
              ? 'फारम बन्द गर्नुहोस्'
              : 'Close Form'
            : lang === 'ne'
            ? 'समीक्षा लेख्नुहोस्'
            : 'Write a Review'}
        </Button>
      </div>

      {success && (
        <div className="p-3 rounded-lg bg-[#EAF4EE] border border-[#0F6B46]/30 text-sm text-[#0F6B46] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl p-4 space-y-4">
          <p className="text-xs text-[#4B5563]">
            {lang === 'ne'
              ? 'नक्कली समीक्षा रोक्न डेलिभरी भइसकेको वास्तविक अर्डर भएका क्रेताले मात्र समीक्षा पेश गर्न सक्छन्।'
              : 'To keep reviews trustworthy, only buyers with a delivered order containing this product can submit a review.'}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'तपाईंको रेटिङ:' : 'Your Rating:'}
            </span>
            <div className="inline-flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  aria-label={`${n} star`}
                  className="p-1 cursor-pointer focus:outline-none"
                >
                  <Star
                    className={`w-5 h-5 ${n <= rating ? 'fill-[#F0B44C] text-[#C27D0E]' : 'text-[#D1D5DB]'}`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1">
                {lang === 'ne' ? 'तपाईंको नाम (ऐच्छिक)' : 'Display Name (Optional)'}
              </label>
              <Input
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                maxLength={80}
                placeholder={lang === 'ne' ? 'जस्तै: सुमन थापा' : 'e.g. Suman Thapa'}
              />
            </div>
            {!user && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    {lang === 'ne' ? 'अर्डर नम्बर *' : 'Order Number *'}
                  </label>
                  <Input
                    required
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    placeholder="SB-2026-XXXXXX"
                    className="font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    {lang === 'ne' ? 'अर्डर सुरक्षा टोकन *' : 'Order Access Token *'}
                  </label>
                  <Input
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder={lang === 'ne' ? 'चेकआउटमा प्राप्त गोप्य कोड' : 'Secret tracking token from checkout'}
                    className="font-mono"
                  />
                </div>
              </>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#18181B] mb-1">
              {lang === 'ne' ? 'तपाईंको अनुभव / समीक्षा *' : 'Your Review *'}
            </label>
            <Textarea
              required
              minLength={5}
              maxLength={800}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                lang === 'ne'
                  ? 'उत्पादनको गुणस्तर, प्याकेजिङ र डेलिभरी अनुभव लेख्नुहोस्...'
                  : 'Share your honest feedback on quality, packaging, and delivery...'
              }
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting
                ? lang === 'ne'
                  ? 'पेश हुँदैछ...'
                  : 'Submitting...'
                : lang === 'ne'
                ? 'समीक्षा प्रकाशित गर्नुहोस्'
                : 'Submit Review'}
            </Button>
          </div>
        </form>
      )}

      {reviews.length > 0 && (
        <div className="divide-y divide-[#F3F4F6]">
          {reviews.map((rev) => (
            <article key={rev.id} className="py-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-[#18181B]">{rev.authorName}</span>
                  {rev.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F6B46]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'प्रमाणित खरिद' : 'Verified Purchase'}
                    </span>
                  )}
                </div>
                <span className="text-xs text-[#4B5563] tabular-nums">{formatDateBS(rev.createdAt, lang)}</span>
              </div>
              <div className="inline-flex items-center gap-0.5" aria-label={`${rev.rating} out of 5 stars`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`w-3.5 h-3.5 ${n <= rev.rating ? 'fill-[#F0B44C] text-[#C27D0E]' : 'text-[#D1D5DB]'}`}
                  />
                ))}
              </div>
              <p className="text-sm text-[#1F2937] leading-relaxed whitespace-pre-line">{rev.comment}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
