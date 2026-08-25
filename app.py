import os
import io
import json
import pandas as pd
import nltk
from flask import Flask, request, jsonify, render_template

# Initialize Flask App
app = Flask(__name__)

# Ensure NLTK VADER lexicon and tokenizers are downloaded
try:
    nltk.data.find('sentiment/vader_lexicon.zip')
except LookupError:
    nltk.download('vader_lexicon', quiet=True)

try:
    nltk.data.find('tokenizers/punkt_tab')
except LookupError:
    nltk.download('punkt_tab', quiet=True)

from nltk.sentiment.vader import SentimentIntensityAnalyzer
from nltk.tokenize import sent_tokenize
sia = SentimentIntensityAnalyzer()

def extract_sentiment_drivers(text):
    """
    Extract words from text that are present in VADER's lexicon and returned as
    positive and negative sentiment drivers.
    """
    if not text or not isinstance(text, str):
        return {"positive": [], "negative": []}
    
    # Split by spaces and strip punctuation to inspect tokens and capture emoticons
    raw_tokens = text.lower().split()
    tokens = []
    for token in raw_tokens:
        t_clean = token.strip(".,!?;:()[]\"'")
        if t_clean:
            tokens.append(t_clean)
        if token != t_clean:
            tokens.append(token)
            
    pos_drivers = []
    neg_drivers = []
    seen = set()
    
    for token in tokens:
        if token in seen:
            continue
        if token in sia.lexicon:
            score = sia.lexicon[token]
            seen.add(token)
            if score > 0:
                pos_drivers.append({"word": token, "score": round(score, 2)})
            elif score < 0:
                neg_drivers.append({"word": token, "score": round(score, 2)})
                
    pos_drivers.sort(key=lambda x: abs(x["score"]), reverse=True)
    neg_drivers.sort(key=lambda x: abs(x["score"]), reverse=True)
    
    return {
        "positive": pos_drivers[:5],
        "negative": neg_drivers[:5]
    }

def analyze_text_sentiment(text):
    """Utility function to perform sentiment analysis on a string, optimizing for long texts."""
    if not text or not isinstance(text, str) or not text.strip():
        return {
            "sentiment": "Neutral",
            "scores": {
                "positive": 0.0,
                "negative": 0.0,
                "neutral": 1.0,
                "compound": 0.0
            },
            "sentences": [],
            "drivers": {"positive": [], "negative": []}
        }
    
    # Tokenize the input text into sentences
    sentences_raw = sent_tokenize(text)
    sentence_data = []
    
    for s in sentences_raw:
        s_clean = s.strip()
        if not s_clean:
            continue
        s_scores = sia.polarity_scores(s_clean)
        s_comp = s_scores['compound']
        
        if s_comp >= 0.05:
            s_sent = 'Positive'
        elif s_comp <= -0.05:
            s_sent = 'Negative'
        else:
            s_sent = 'Neutral'
            
        sentence_data.append({
            "text": s_clean,
            "sentiment": s_sent,
            "scores": {
                "positive": round(s_scores['pos'], 4),
                "negative": round(s_scores['neg'], 4),
                "neutral": round(s_scores['neu'], 4),
                "compound": round(s_comp, 4)
            },
            "drivers": extract_sentiment_drivers(s_clean)
        })
        
    num_sentences = len(sentence_data)
    
    if num_sentences == 0:
        return {
            "sentiment": "Neutral",
            "scores": {
                "positive": 0.0,
                "negative": 0.0,
                "neutral": 1.0,
                "compound": 0.0
            },
            "sentences": [],
            "drivers": {"positive": [], "negative": []}
        }
        
    # Apply long text optimization: average sentence metrics for 3+ sentences
    if num_sentences >= 3:
        avg_pos = sum(s['scores']['positive'] for s in sentence_data) / num_sentences
        avg_neg = sum(s['scores']['negative'] for s in sentence_data) / num_sentences
        avg_neu = sum(s['scores']['neutral'] for s in sentence_data) / num_sentences
        avg_compound = sum(s['scores']['compound'] for s in sentence_data) / num_sentences
        
        compound = round(avg_compound, 4)
        scores = {
            "positive": round(avg_pos, 4),
            "negative": round(avg_neg, 4),
            "neutral": round(avg_neu, 4),
            "compound": compound
        }
    else:
        # Standard VADER scoring for short texts (1 or 2 sentences)
        raw_scores = sia.polarity_scores(text)
        compound = raw_scores['compound']
        scores = {
            "positive": round(raw_scores['pos'], 4),
            "negative": round(raw_scores['neg'], 4),
            "neutral": round(raw_scores['neu'], 4),
            "compound": round(compound, 4)
        }
        
    if compound >= 0.05:
        sentiment = 'Positive'
    elif compound <= -0.05:
        sentiment = 'Negative'
    else:
        sentiment = 'Neutral'
        
    return {
        "sentiment": sentiment,
        "scores": scores,
        "sentences": sentence_data,
        "drivers": extract_sentiment_drivers(text)
    }

@app.route('/')
def home():
    """Render the homepage."""
    return render_template('index.html')

@app.route('/api/analyze', methods=['POST'])
def analyze_single():
    """Analyze sentiment of a single text input."""
    data = request.get_json() or {}
    text = data.get('text', '')
    
    if not text:
        return jsonify({"error": "No text provided"}), 400
        
    result = analyze_text_sentiment(text)
    return jsonify({
        "success": True,
        "text": text,
        **result
    })

@app.route('/api/analyze-csv', methods=['POST'])
def analyze_csv():
    """Analyze sentiment of a selected column in an uploaded CSV file."""
    if 'file' not in request.files:
        return jsonify({"error": "No file uploaded"}), 400
        
    file = request.files['file']
    column = request.form.get('column', '').strip()
    
    if file.filename == '':
        return jsonify({"error": "No file selected"}), 400
        
    if not column:
        return jsonify({"error": "No column selected for analysis"}), 400
        
    try:
        # Read the uploaded CSV file
        # Check file extension
        if not file.filename.endswith('.csv'):
            return jsonify({"error": "Uploaded file must be in CSV format"}), 400
            
        # Read file content into pandas
        stream = io.StringIO(file.stream.read().decode("utf-8"), newline=None)
        df = pd.read_csv(stream)
        
        if column not in df.columns:
            return jsonify({"error": f"Column '{column}' not found in the CSV file"}), 400
            
        # Fill NA values in target column with empty string
        df_target = df[column].fillna('').astype(str)
        
        sentiments = []
        compounds = []
        positives = []
        negatives = []
        neutrals = []
        
        for val in df_target:
            res = analyze_text_sentiment(val)
            sentiments.append(res['sentiment'])
            compounds.append(res['scores']['compound'])
            positives.append(res['scores']['positive'])
            negatives.append(res['scores']['negative'])
            neutrals.append(res['scores']['neutral'])
            
        # Append results to dataframe
        df['sentiment'] = sentiments
        df['sentiment_compound'] = compounds
        df['sentiment_positive'] = positives
        df['sentiment_negative'] = negatives
        df['sentiment_neutral'] = neutrals
        
        # Calculate summary statistics
        total_rows = len(df)
        pos_count = sentiments.count('Positive')
        neg_count = sentiments.count('Negative')
        neu_count = sentiments.count('Neutral')
        
        summary = {
            "total": total_rows,
            "positive": pos_count,
            "negative": neg_count,
            "neutral": neu_count,
            "positive_pct": round((pos_count / total_rows) * 100, 2) if total_rows > 0 else 0,
            "negative_pct": round((neg_count / total_rows) * 100, 2) if total_rows > 0 else 0,
            "neutral_pct": round((neu_count / total_rows) * 100, 2) if total_rows > 0 else 0,
            "avg_compound": round(sum(compounds) / total_rows, 4) if total_rows > 0 else 0
        }
        
        # Convert records to JSON-serializable list of dicts
        # Handle cases with NaN in other columns by converting them to None (JSON null)
        df_filled = df.where(pd.notnull(df), None)
        records = df_filled.to_dict(orient='records')
        
        return jsonify({
            "success": True,
            "summary": summary,
            "data": records
        })
        
    except Exception as e:
        return jsonify({"error": f"Error processing CSV: {str(e)}"}), 500

if __name__ == '__main__':
    # Running Flask app on port 5000
    app.run(debug=True, host='127.0.0.1', port=5000)
