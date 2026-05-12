from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter, A4, landscape
from reportlab.lib.utils import ImageReader
import io
import os
from datetime import date
#import getcerts
import testsqlview
from getcerts import fullname


def add_text_to_certificate(png_path, output_pdf_path, text_overlays,
                            page_size=(792, 612), font_path='AmsterdamOne.ttf', default_font_size=40):  # Letter landscape: 11"x8.5"
    """
    Add text to a PNG certificate and save as PDF

    Args:
        png_path (str): Path to the PNG certificate
        output_pdf_path (str): Path for the output PDF
        text_overlays (list): List of dictionaries with text overlay info
                             Each dict should have: 'text', 'x', 'y', 'font_size' (optional), 'color' (optional)
        page_size (tuple): PDF page size (default: A4)
        font_path (str): Path to custom font file (optional)
        default_font_size (int): Default font size if not specified per text
    """

    # Load the PNG image
    img = Image.open(png_path)

    # Convert to RGB if it's RGBA (for better PDF compatibility)
    if img.mode == 'RGBA':
        # Create a white background
        background = Image.new('RGB', img.size, (255, 255, 255))
        background.paste(img, mask=img.split()[-1])  # Use alpha channel as mask
        img = background
    elif img.mode != 'RGB':
        img = img.convert('RGB')

    # Create a drawing context
    draw = ImageDraw.Draw(img)

    # Add text overlays
    for overlay in text_overlays:
        text = overlay['text']
        x = overlay['x']
        y = overlay['y']
        font_size = overlay.get('font_size', default_font_size)
        color = overlay.get('color', 'black')

        # Load font
        try:
            if font_path and os.path.exists(font_path):
                font = ImageFont.truetype(font_path, font_size)
            else:
                # Try to use a default system font
                font = ImageFont.truetype("arial.ttf", font_size)
        except:
            # Fallback to default font
            font = ImageFont.load_default()

        # Draw the text
        img_width, img_height = img.size
        center_x = img_width // 2

        #draw.text((x, y), text, fill=color, font=font)
        draw.text((center_x, 380), text, fill=color, font=font, anchor="mt")

    #print fecha
    d = date.today()
    fecha = d.strftime("%B %d, %Y")

    #font = ImageFont.truetype(font_path, 10)
    font = ImageFont.truetype("arial.ttf", 15)
    draw.text((center_x, 550), fecha, fill=color, font=font, anchor="mt")

    # Save the modified image to a bytes buffer
    img_buffer = io.BytesIO()
    img.save(img_buffer, format='PNG')
    img_buffer.seek(0)

    # Create PDF
    c = canvas.Canvas(output_pdf_path, pagesize=page_size)

    # Calculate scaling to fit the image on the page
    page_width, page_height = page_size
    img_width, img_height = img.size

    # Scale to fit while maintaining aspect ratio
    scale_x = page_width / img_width
    scale_y = page_height / img_height
    scale = min(scale_x, scale_y) * 0.9  # 0.9 for some margin

    new_width = img_width * scale
    new_height = img_height * scale

    # Center the image on the page
    x_offset = (page_width - new_width) / 2
    y_offset = (page_height - new_height) / 2

    # Add image to PDF
    img_reader = ImageReader(img_buffer)
    c.drawImage(img_reader, x_offset, y_offset, new_width, new_height)

    # Save the PDF
    c.save()
    print(f"PDF saved successfully to: {output_pdf_path}")


def get_text_position_helper(png_path):
    """
    Helper function to display image dimensions for positioning text
    """
    img = Image.open(png_path)
    print(f"Image dimensions: {img.size[0]} x {img.size[1]} pixels")
    print("Use these dimensions to determine x, y coordinates for text placement")
    print("Coordinates start from top-left corner (0, 0)")


# Example usage
if __name__ == "__main__":
    # Example configuration
    certificate_png = "certificate.png"  # Your PNG file path
    #lista = getcerts.namelist
    lista = testsqlview.namelist
    for item in lista:
        fullname = item[1].title().strip() + ' ' + item[2].title().strip()
        certtype = ''
        # Define text overlays - adjust coordinates based on your certificate layout
        width = 24
        text0 = fullname
        if item[3] == 1:
            certificate_png = "./format/nop.png"  # Your PNG file path
            certtype = 'Network'
        elif item[3] == 2:
            certificate_png = "./format/cloud.png"
            certtype = 'Cloud'
        elif item[3] == 3:
            certificate_png = "./format/cyber.png"
            certtype = 'Cyber'
        elif item[3] == 4:
            certificate_png = "./format/database.png"
            certtype = 'Data'
        else:
            certificate_png = "./format/it.png"
            certtype = 'IT'
        output_pdf = "./pdfs/" + fullname + '_'+ certtype +'.pdf'

        text1 = text0.center(24)
        fecha = date.today()
        fecha = fecha.strftime("%B %d, %Y")

        text_overlays = [
            {
                'text': text1,
                'x': 225,  # X coordinate (pixels from left)
                'y': 380,  # Y coordinate (pixels from top)
                'font_size': 40,
                'color': 'black',
                'center': True,
                'font_path': '/font/AmsterdamOne.ttf'
        }
        ]

        # Optional: Check image dimensions first
        if os.path.exists(certificate_png):
            get_text_position_helper(certificate_png)

        # Generate the PDF
        try:
            add_text_to_certificate(
                png_path=certificate_png,
                output_pdf_path=output_pdf,
                text_overlays=text_overlays,
                page_size=(792, 612),  # Letter size landscape (11" x 8.5")
                default_font_size=24
            )
        except FileNotFoundError:
            print(f"Error: Could not find {certificate_png}")
            print("Please make sure the PNG file exists and the path is correct")
        except Exception as e:
            print(f"Error: {e}")


# Alternative simple function for quick use
def simple_certificate_pdf(png_path, name, course, date, output_path="certificate.pdf"):
    """
    Simplified function for common certificate text additions
    """
    text_overlays = [
        {'text': name, 'x': 300, 'y': 400, 'font_size': 36, 'color': 'navy'},
        {'text': course, 'x': 250, 'y': 500, 'font_size': 28, 'color': 'darkgreen'},
        {'text': date, 'x': 400, 'y': 600, 'font_size': 20, 'color': 'black'}
    ]

    add_text_to_certificate(png_path, output_path, text_overlays)